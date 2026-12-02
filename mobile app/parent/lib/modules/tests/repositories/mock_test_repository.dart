import 'dart:async';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/test_models.dart';
import 'test_repository_interface.dart';

/// Demo tests: one live now, one upcoming, one with results. Answer sheets are kept in memory.
class MockTestRepository implements ITestRepository {
  MockTestRepository(this._cache, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final CacheService _cache;
  final DateTime Function() _clock;
  final _changes = StreamController<String>.broadcast();

  /// "{childId}_{testId}" -> the answers sent (inspectable in tests).
  final submissions = <String, Map<String, Object>>{};

  static const _qs = [
    TestItem(id: 'q1', prompt: 'Which of these is a quadratic equation?', options: ['x + 1 = 0', 'x² - 4 = 0', 'x³ = 8', '1/x = 2']),
    TestItem(id: 'q2', type: 'True / False', prompt: 'A quadratic equation can have at most two real roots.', options: ['True', 'False']),
    TestItem(id: 'q3', section: 'B', type: 'Short Answer', prompt: 'Solve x² - 5x + 6 = 0.', marks: 3),
  ];

  List<ChildTest> demo(String childId) {
    final now = _clock();
    String day(int d) => now.add(Duration(days: d)).toIso8601String().substring(0, 10);
    final start = now.subtract(const Duration(minutes: 5));
    return [
      ChildTest(
        id: 'tst_live', title: 'Quadratic Equations Quiz', subject: 'Mathematics', type: 'Quiz', status: 'live', date: day(0), time: '10:00',
        duration: 30, totalMarks: 5, questions: _qs, opensAt: start, endsAt: start.add(const Duration(minutes: 30)),
        closesAt: start.add(const Duration(minutes: 36)),
      ),
      ChildTest(id: 'tst_up', title: 'Trigonometry Review', subject: 'Mathematics', date: day(2), time: '09:30', duration: 45, totalMarks: 5, questions: _qs),
      ChildTest(
        id: 'tst_done', title: 'Unit Test 3: Roots', subject: 'Mathematics', status: 'completed', date: day(-7), time: '09:30', duration: 45, totalMarks: 5,
        questions: _qs, submittedAt: now.subtract(const Duration(days: 7)), score: const TestScore(score: 4, total: 5, percent: 80, marks: {'q1': 1, 'q2': 1, 'q3': 2}),
      ),
    ];
  }

  @override
  Stream<List<ChildTest>> watchTests(String childId) => cacheFirst(
        cache: _cache,
        key: 'tests:$childId',
        refreshOn: _changes.stream.where((c) => c == childId),
        fetch: () async {
          await MockLatency.wait();
          return sortTests([
            for (final t in demo(childId)) submissions.containsKey('${childId}_${t.id}') ? t.copyWith(submittedAt: _clock()) : t,
          ]);
        },
      );

  @override
  Future<void> submit({required String childId, required ChildTest test, required Map<String, Object> answers, required DateTime startedAt}) async {
    await MockLatency.wait();
    final key = '${childId}_${test.id}';
    if (submissions.containsKey(key) || test.status != 'live' || test.closesAt == null || !_clock().isBefore(test.closesAt!)) {
      throw AppException(message: 'This test is closed or was already submitted.');
    }
    submissions[key] = cleanTestAnswers(test, answers);
    _changes.add(childId);
  }
}
