import '../models/task_models.dart';

abstract class IStaffTaskRepository {
  /// Cache-first: the tasks assigned to the signed-in staff member, in [taskOrder].
  Stream<List<StaffTask>> watch();

  /// Open → In progress ([startTaskPatch]).
  Future<void> start(String id);

  /// Open / In progress → Done, with an optional note ([doneTaskPatch]).
  Future<void> complete(String id, {String note = ''});
}
