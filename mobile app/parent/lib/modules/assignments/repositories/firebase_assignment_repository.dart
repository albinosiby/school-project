import '../../../utils/services/firebase/parent_session.dart';
import '../models/assignment_models.dart';
import 'assignment_repository_interface.dart';

/// `par_assignments` of the child: one doc per marked assignment (functions/assignmentPlan.js).
class FirebaseAssignmentRepository implements IAssignmentRepository {
  FirebaseAssignmentRepository(this._session);
  final ParentSession _session;

  @override
  Stream<List<SubjectAssignments>> watchAssignments(String childId) => _session
      .col('par_assignments')
      .where('studentId', isEqualTo: childId)
      .snapshots()
      .map((q) => bySubject([for (final d in q.docs) AssignmentMark.fromJson(d.id, d.data())]));
}
