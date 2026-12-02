import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/test_models.dart';
import 'test_repository_interface.dart';

/// `par_tests/{studentId}_{testId}`: the class's published tests without the answer key (functions/onlineTests.js).
/// Answers go once to `par_test_submissions/{studentId}_{testId}` (rules: own child, live, inside the window, the
/// test's own question ids); the server grades them. The child's own answer sheets are watched too, so a test shows
/// as submitted at once (before the server has updated the copy).
class FirebaseTestRepository implements ITestRepository {
  FirebaseTestRepository(this._session);
  final ParentSession _session;

  @override
  Stream<List<ChildTest>> watchTests(String childId) {
    late final StreamController<List<ChildTest>> out;
    List<ChildTest>? tests;
    var sent = <String, DateTime>{};
    final subs = <StreamSubscription<Object?>>[];
    void emit() {
      final t = tests;
      if (t == null || out.isClosed) return;
      out.add(sortTests([for (final x in t) x.submitted || !sent.containsKey(x.id) ? x : x.copyWith(submittedAt: sent[x.id])]));
    }

    out = StreamController<List<ChildTest>>(
      onListen: () {
        subs.add(_session.col('par_tests').where('studentId', isEqualTo: childId).snapshots().listen((q) {
          tests = [for (final d in q.docs) ChildTest.fromJson(d.data())];
          emit();
        }, onError: out.addError));
        subs.add(_session.col('par_test_submissions').where('studentId', isEqualTo: childId).snapshots().listen((q) {
          sent = {
            for (final d in q.docs) '${d.data()['testId'] ?? ''}': DateTime.tryParse('${d.data()['submittedAt'] ?? ''}') ?? DateTime.now(),
          };
          emit();
        }, onError: (_) {}));
      },
      onCancel: () async {
        for (final s in subs) {
          await s.cancel();
        }
      },
    );
    return out.stream;
  }

  @override
  Future<void> submit({required String childId, required ChildTest test, required Map<String, Object> answers, required DateTime startedAt}) async {
    if (_session.schoolId.isEmpty || _session.uid.isEmpty) throw AppException(message: 'Sign in again to submit the test.');
    try {
      await _session.col('par_test_submissions').doc('${childId}_${test.id}').set({
        'studentId': childId,
        'testId': test.id,
        'uid': _session.uid,
        'answers': cleanTestAnswers(test, answers),
        'startedAt': startedAt.toUtc().toIso8601String(),
        'submittedAt': nowUtc(),
      });
    } on FirebaseException catch (e) {
      throw AppException(
        message: e.code == 'permission-denied' ? 'This test is closed or was already submitted.' : 'Could not submit. Check your connection and try again.',
      );
    }
  }
}
