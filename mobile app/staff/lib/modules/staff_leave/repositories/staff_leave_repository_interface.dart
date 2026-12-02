import '../models/staff_leave_models.dart';

abstract class IStaffLeaveRepository {
  /// Cache-first: own leave requests (with withdrawn copies as Cancelled), newest first, and the leave policy.
  Stream<LeaveOverview> watch();

  /// Writes `staff_leaves/{id}` and its `approvals/lv_{id}` mirror; returns the new request.
  Future<StaffLeave> apply(LeaveDraft draft);

  /// Withdraws a Pending request: keeps a copy in `lm_withdrawn/{id}` and deletes `staff_leaves/{id}`.
  Future<void> withdraw(String id);
}
