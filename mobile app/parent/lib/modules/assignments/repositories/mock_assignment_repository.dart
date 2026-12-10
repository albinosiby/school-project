import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/assignment_models.dart';
import 'assignment_repository_interface.dart';

/// Demo marks: two subjects with assignments marked in Term 1.
class MockAssignmentRepository implements IAssignmentRepository {
  MockAssignmentRepository(this._cache);
  final CacheService _cache;

  static List<AssignmentMark> demo() {
    final now = DateTime.now();
    AssignmentMark m(String subject, int n, int marks, int max, String title, int daysAgo) => AssignmentMark(
      id: '${subject}_$n', subject: subject, periodId: 't1', periodName: 'Term 1', number: n, maxMarks: max, marks: marks, title: title, date: now.subtract(Duration(days: daysAgo)),
    );
    return [
      m('Mathematics', 1, 17, 20, 'Linear equations worksheet', 40),
      m('Mathematics', 2, 14, 20, 'Quadratics practice', 12),
      m('Science', 1, 9, 10, 'Lab record: acids and bases', 25),
    ];
  }

  @override
  Stream<List<SubjectAssignments>> watchAssignments(String childId) => cacheFirst(
    cache: _cache,
    key: 'assignments:$childId',
    fetch: () async {
      await MockLatency.wait();
      return bySubject(demo());
    },
  );
}
