import '../models/staff_attendance_models.dart';

abstract class IStaffAttendanceRepository {
  /// Cache-first: today's check-in day, the days of [month] (YYYY-MM), the regularization requests and `checkInBy`.
  Stream<StaffAttendanceMonth> watch(String month);

  /// First punch of today: `staff_attendance/{date}_{staffId}` with status Present / Late.
  Future<void> checkIn();

  /// Sets today's `out` (only `out` and the stamp change).
  Future<void> checkOut();

  /// Creates a Pending request, or edits one ([id]) while it is still Pending.
  Future<void> saveRegularization(RegularizationDraft draft, {String? id});

  /// Withdraws (deletes) a Pending request.
  Future<void> withdrawRegularization(String id);
}
