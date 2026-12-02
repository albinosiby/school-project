import '../models/leave_models.dart';

abstract class ILeaveRepository {
  Stream<List<LeaveRequest>> watchLeaves(String childId);

  /// History + allowances + attendance base (cache-first; re-emits after [apply]).
  Stream<LeaveOverview> watchOverview(String childId);

  /// Sends the request; [attachment] is uploaded first and stored on it as `attachment` {name, url, path, type, size}.
  Future<LeaveRequest> apply({
    required String childId,
    required DateTime from,
    required DateTime to,
    required String reason,
    LeaveType type = LeaveType.other,
    LeaveSlipFile? attachment,
  });
}
