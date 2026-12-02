import '../models/test_models.dart';

/// Online tests of the selected child (`par_tests`) and the one-off answer sheet (`par_test_submissions`).
abstract class ITestRepository {
  /// Cache-first: emits the cached value (if any), then the fresh value; newest first.
  Stream<List<ChildTest>> watchTests(String childId);

  /// Sends [childId]'s answers to [test] (once). Throws [AppException] with a message to show on failure.
  Future<void> submit({required String childId, required ChildTest test, required Map<String, Object> answers, required DateTime startedAt});
}

/// Live first, then upcoming, then the rest by date (newest first).
List<ChildTest> sortTests(List<ChildTest> list) {
  int rank(ChildTest t) => switch (t.status) { 'live' => 0, 'upcoming' => 1, _ => 2 };
  return list..sort((a, b) {
    final r = rank(a).compareTo(rank(b));
    if (r != 0) return r;
    final d = '${a.date} ${a.time}'.compareTo('${b.date} ${b.time}');
    return rank(a) == 1 ? d : -d;
  });
}
