import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/staff_session.dart';
import '../models/task_models.dart';
import 'task_repository_interface.dart';

/// `stf_tasks where assigneeStaffId == myStaffId` (DATA_CONTRACT §18), sorted on the device (no composite index needed).
/// The snapshot listener is cache-first through Firestore's offline cache.
class FirebaseStaffTaskRepository implements IStaffTaskRepository {
  FirebaseStaffTaskRepository(this._session);
  final StaffSession _session;

  @override
  Stream<List<StaffTask>> watch() => _session.whenReady(
    () => _session.col('stf_tasks').where('assigneeStaffId', isEqualTo: _session.staffId).snapshots().map(
      (q) => [for (final d in q.docs) StaffTask.fromJson(d.data(), id: d.id)]..sort(taskOrder),
    ),
  );

  Future<StaffTask> _mine(String id) async {
    final d = (await _session.col('stf_tasks').doc(id).get()).data();
    if (d == null) throw AppException(message: 'This task no longer exists.');
    final t = StaffTask.fromJson(d, id: id);
    if (t.assigneeStaffId != _session.staffId) throw AppException(message: 'This task is assigned to someone else.', statusCode: 403);
    return t;
  }

  @override
  Future<void> start(String id) async {
    final t = await _mine(id);
    if (!t.canStart) throw AppException(message: 'This task is already ${t.status.toLowerCase()}.');
    await _session.col('stf_tasks').doc(id).update(startTaskPatch(uid: _session.uid, at: nowUtc()));
  }

  @override
  Future<void> complete(String id, {String note = ''}) async {
    final t = await _mine(id);
    if (!t.canComplete) throw AppException(message: 'This task is already ${t.status.toLowerCase()}.');
    await _session.col('stf_tasks').doc(id).update(doneTaskPatch(uid: _session.uid, at: nowUtc(), note: note));
  }
}
