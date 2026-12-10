import '../models/assignment_models.dart';

/// The selected child's marks in the school's graded assignments.
abstract class IAssignmentRepository {
  /// Cache-first: emits the cached value (if any), then the fresh value; grouped by subject.
  Stream<List<SubjectAssignments>> watchAssignments(String childId);
}
