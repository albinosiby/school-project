import 'dart:async';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/modules/tests/bloc/take_test_bloc.dart';
import 'package:parent_app/modules/tests/models/test_models.dart';
import 'package:parent_app/modules/tests/repositories/firebase_test_repository.dart';
import 'package:parent_app/modules/tests/repositories/mock_test_repository.dart';
import 'package:parent_app/modules/tests/repositories/test_repository_interface.dart';
import 'package:parent_app/modules/tests/screens/test_detail_screen.dart';
import 'package:parent_app/utils/exceptions/app_exception.dart';
import 'package:parent_app/utils/services/cache_service.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'helpers/pump_app.dart';

/// A `par_tests` copy as functions/onlineTests.js writes it (no answer key).
Map<String, dynamic> copyDoc(String studentId, {String status = 'live', int? opensAtMs, Map<String, dynamic>? extra}) {
  final opens = opensAtMs ?? DateTime.now().subtract(const Duration(minutes: 5)).millisecondsSinceEpoch;
  return {
    'testId': 'tst1', 'studentId': studentId, 'classId': 'cls_10B', 'title': 'Quadratics', 'subject': 'Mathematics', 'type': 'Quiz', 'status': status,
    'date': '2026-11-27', 'time': '10:00', 'duration': 30, 'totalMarks': 5, 'nq': 3, 'questionIds': ['q1', 'q2', 'q3'],
    'questions': [
      {'id': 'q1', 'section': 'A', 'type': 'MCQ', 'prompt': 'Pick', 'marks': 1, 'options': ['a', 'b', 'c', 'd']},
      {'id': 'q2', 'section': 'A', 'type': 'True / False', 'prompt': 'True?', 'marks': 1, 'options': ['True', 'False']},
      {'id': 'q3', 'section': 'B', 'type': 'Short Answer', 'prompt': 'Explain', 'marks': 3, 'options': <String>[]},
    ],
    if (status != 'upcoming') ...{'opensAtMs': opens, 'endsAtMs': opens + 30 * 60000, 'closesAtMs': opens + 36 * 60000},
    ...?extra,
  };
}

class _FailingRepo implements ITestRepository {
  @override
  Stream<List<ChildTest>> watchTests(String childId) => const Stream.empty();
  @override
  Future<void> submit({required String childId, required ChildTest test, required Map<String, Object> answers, required DateTime startedAt}) async =>
      throw AppException(message: 'This test is closed or was already submitted.');
}

void main() {
  group('model', () {
    final start = DateTime(2026, 11, 27, 10);
    final t = ChildTest.fromJson(copyDoc('stu_1', opensAtMs: start.millisecondsSinceEpoch));

    test('reads the copy; a question never has a key', () {
      expect(t.id, 'tst1');
      expect(t.questions.map((q) => q.typed), [false, false, true]);
      expect(t.endsAt, start.add(const Duration(minutes: 30)));
      expect(t.closesAt, start.add(const Duration(minutes: 36)));
    });

    test('phase and timer follow the window', () {
      expect(t.phaseAt(start.add(const Duration(minutes: 10))), TestPhase.open);
      expect(t.remainingAt(start.add(const Duration(minutes: 10))), const Duration(minutes: 20));
      expect(t.phaseAt(start.add(const Duration(minutes: 30))), TestPhase.timeUp);
      expect(t.remainingAt(start.add(const Duration(hours: 1))), Duration.zero);
      expect(ChildTest.fromJson(copyDoc('s', status: 'upcoming')).phaseAt(start), TestPhase.upcoming);
      expect(t.copyWith(submittedAt: start).phaseAt(start), TestPhase.submitted);
    });

    test('the score shows only once the results are published', () {
      final res = {'result': {'score': 4, 'total': 5, 'percent': 80, 'pending': 1, 'marks': {'q1': 1}}, 'submission': {'submittedAt': '2026-11-27T04:40:00Z'}};
      expect(ChildTest.fromJson(copyDoc('s', status: 'completed', extra: res)).score, const TestScore(score: 4, total: 5, percent: 80, pending: 1, marks: {'q1': 1}));
      expect(ChildTest.fromJson(copyDoc('s', extra: res)).score, isNull);
      expect(ChildTest.fromJson(copyDoc('s', extra: res)).submitted, isTrue);
    });

    test('only valid answers are sent', () {
      expect(cleanTestAnswers(t, {'q1': 2, 'q2': 5, 'q3': '  x = 2  ', 'q9': 1}), {'q1': 2, 'q3': 'x = 2'});
      expect(cleanTestAnswers(t, {'q1': 'b', 'q3': '   '}), isEmpty);
    });
  });

  group('firebase repository', () {
    late FakeFirebaseFirestore db;
    late ParentSession session;
    const sid = 'sch_1', uid = 'par_1', child = 'stu_101';

    setUp(() async {
      db = FakeFirebaseFirestore();
      session = ParentSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)));
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'parent', 'studentIds': [child], 'classIds': ['cls_10B']});
      await db.doc('schools/$sid/students/$child').set({'name': 'Aarav', 'classId': 'cls_10B'});
      await session.load();
      await db.doc('schools/$sid/par_tests/${child}_tst1').set(copyDoc(child));
      await db.doc('schools/$sid/par_tests/stu_other_tst1').set(copyDoc('stu_other'));
    });

    test('watches the child\'s copies and writes one answer sheet', () async {
      final repo = FirebaseTestRepository(session);
      final list = await repo.watchTests(child).first;
      expect(list.single.title, 'Quadratics');
      expect(list.single.submitted, isFalse);
      await repo.submit(childId: child, test: list.single, answers: {'q1': 1, 'q2': 0, 'q3': ' two roots ', 'zz': 1}, startedAt: DateTime.utc(2026, 11, 27, 4, 31));
      final doc = (await db.doc('schools/$sid/par_test_submissions/${child}_tst1').get()).data()!;
      expect(doc.keys.toSet(), {'studentId', 'testId', 'uid', 'answers', 'startedAt', 'submittedAt'});
      expect(doc['answers'], {'q1': 1, 'q2': 0, 'q3': 'two roots'});
      expect(doc['uid'], uid);
      expect(doc['startedAt'], '2026-11-27T04:31:00.000Z');
      final after = await repo.watchTests(child).firstWhere((l) => l.single.submitted);
      expect(after.single.phaseAt(DateTime.now()), TestPhase.submitted);
    });
  });

  group('taking a test', () {
    final start = DateTime(2026, 11, 27, 10);
    final t = ChildTest.fromJson(copyDoc('stu_1', opensAtMs: start.millisecondsSinceEpoch));

    test('answers, then submits automatically when the time runs out', () async {
      var now = start.add(const Duration(minutes: 29, seconds: 58));
      final ticks = StreamController<void>();
      final repo = MockTestRepository(CacheService(), clock: () => now);
      final bloc = TakeTestBloc(repo, test: t, childId: 'stu_1', clock: () => now, ticker: ticks.stream);
      expect(bloc.state.remaining, const Duration(seconds: 2));
      bloc.add(const TakeTestAnswered('q1', 2));
      bloc.add(const TakeTestAnswered('q3', 'roots'));
      await Future<void>.delayed(Duration.zero);
      now = start.add(const Duration(minutes: 30));
      ticks.add(null);
      await expectLater(bloc.stream, emitsThrough(predicate<TakeTestState>((s) => s.done)));
      expect(bloc.state.auto, isTrue);
      expect(repo.submissions['stu_1_tst1'], {'q1': 2, 'q3': 'roots'});
      await bloc.close();
      await ticks.close();
    });

    test('a refused submission shows the reason and can be retried', () async {
      final bloc = TakeTestBloc(_FailingRepo(), test: t, childId: 'stu_1', clock: () => start, ticker: const Stream.empty());
      bloc.add(const TakeTestSubmitted());
      await expectLater(bloc.stream, emitsThrough(predicate<TakeTestState>((s) => s.status == TakeStatus.failed)));
      expect(bloc.state.error, 'This test is closed or was already submitted.');
      await bloc.close();
    });
  });

  testWidgets('a parent opens the live test from More, answers and submits once', (t) async {
    await setUpTestApp(signedIn: true);
    final ticks = StreamController<void>.broadcast();
    takeTestTicker = () => ticks.stream;
    addTearDown(() {
      takeTestTicker = null;
      ticks.close();
    });
    await pumpApp(t, location: '/more/tests');
    expect(find.text('Quadratic Equations Quiz'), findsOneWidget);
    expect(find.text('Live now'), findsOneWidget);
    expect(find.text('Result: 4/5'), findsOneWidget);
    await t.tap(find.text('Quadratic Equations Quiz'));
    await t.pumpAndSettle();
    await t.tap(find.text('Start test'));
    await t.pumpAndSettle();
    expect(find.byKey(const Key('test-timer')), findsOneWidget);
    await t.tap(find.byKey(const Key('option-q1-1')));
    await t.tap(find.byKey(const Key('option-q2-0')));
    await t.pump();
    expect(find.text('2/3 answered'), findsOneWidget);
    await t.ensureVisible(find.text('Submit answers'));
    await t.pumpAndSettle();
    await t.tap(find.text('Submit answers'));
    await t.pumpAndSettle();
    expect(find.textContaining('1 question is not answered'), findsOneWidget);
    await t.tap(find.text('Submit'));
    await t.pumpAndSettle();
    expect(find.text('Answers submitted'), findsOneWidget);
    final repo = getIt<ITestRepository>() as MockTestRepository;
    expect(repo.submissions.values.single, {'q1': 1, 'q2': 0});
  });
}
