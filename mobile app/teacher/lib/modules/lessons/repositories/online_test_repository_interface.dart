import '../models/online_test_models.dart';

/// Online tests (collection `ts_tests`).
abstract class IOnlineTestRepository {
  Future<List<OnlineTest>> getAll();
  Future<OnlineTest?> get(String id);
  /// Creates a test; an empty [OnlineTest.id] gets a generated one.
  Future<OnlineTest> create(OnlineTest test);
  Future<void> update(OnlineTest test);
  Future<void> delete(String id);
  /// Records that the test link was shared.
  Future<void> share(String id);
  /// Queues a parent/student notification about a test.
  Future<void> notify(String text);
  /// Graded answer sheets of [testId] (`ts_test_results`, server-written), by roll.
  Future<List<TestResult>> results(String testId);
  /// The teacher's [marks] for the short answer [questionId] of [result]; the score is recomputed (the server too).
  Future<void> markAnswer(OnlineTest test, TestResult result, String questionId, int marks);
  /// Emits when tests or results change.
  Stream<void> watch();
}
