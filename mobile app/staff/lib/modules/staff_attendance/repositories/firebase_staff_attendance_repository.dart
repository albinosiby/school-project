import 'dart:async';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/staff_session.dart';
import '../../profile/models/profile_models.dart' show RoleSettings;
import '../../staff_leave/models/staff_leave_models.dart' show LeavePolicy;
import '../models/staff_attendance_models.dart';
import 'staff_attendance_repository_interface.dart';

/// Own `staff_attendance` days and `staff_regularizations` (contract 12.1). Reads filter on `staffId` only (what the
/// rules check); the month is picked on the device, so no composite index is needed.
class FirebaseStaffAttendanceRepository implements IStaffAttendanceRepository {
  FirebaseStaffAttendanceRepository(this._session);
  final StaffSession _session;

  @override
  Stream<StaffAttendanceMonth> watch(String month) => _session.whenReady(() {
    final staffId = _session.staffId;
    final today = isoDay(Clock.now());
    final todayDoc = _session.col('staff_attendance').doc(StaffDay.idFor(today, staffId)).snapshots().map((s) => s.data() == null ? null : StaffDay.fromJson(s.data()!));
    final days = _session.col('staff_attendance').where('staffId', isEqualTo: staffId).snapshots().map(
      (q) => [for (final d in q.docs) StaffDay.fromJson(d.data())]..sort((a, b) => b.date.compareTo(a.date)),
    );
    final regs = _session.col('staff_regularizations').where('staffId', isEqualTo: staffId).snapshots().map(
      (q) => [for (final d in q.docs) Regularization.fromJson(d.data(), id: d.id)]..sort((a, b) => b.at.compareTo(a.at)),
    );
    final policy = _session.col('set_leave_policy').doc('policy').snapshots().map((s) => LeavePolicy.fromJson(s.data()).checkInBy);
    return combineLatestAll([todayDoc, days, regs, policy, _session.watchRoleSettings()]).map((v) {
      final all = v[1] as List<StaffDay>;
      final role = v[4] as RoleSettings;
      return StaffAttendanceMonth(
        month: month,
        today: v[0] as StaffDay?,
        days: [for (final d in all) if (d.date.startsWith(month)) d],
        regularizations: v[2] as List<Regularization>,
        checkInBy: role.checkInOr(v[3] as String),
        checkOutBy: role.checkOut,
      );
    });
  });

  @override
  Future<void> checkIn() async {
    final now = Clock.now();
    final date = isoDay(now);
    final ref = _session.col('staff_attendance').doc(StaffDay.idFor(date, _session.staffId));
    final cur = await ref.get();
    if (cur.exists && '${cur.data()?['in'] ?? ''}'.isNotEmpty) throw AppException(message: 'You already checked in today.');
    final policy = await _session.col('set_leave_policy').doc('policy').get();
    final role = await _session.roleSettings();
    final by = role.checkInOr(LeavePolicy.fromJson(policy.data()).checkInBy);
    await ref.set(checkInDoc(staffId: _session.staffId, uid: _session.uid, date: date, time: hhmm(now), checkInBy: by));
  }

  @override
  Future<void> checkOut() async {
    final now = Clock.now();
    final ref = _session.col('staff_attendance').doc(StaffDay.idFor(isoDay(now), _session.staffId));
    if (!(await ref.get()).exists) throw AppException(message: 'Check in before checking out.');
    final role = await _session.roleSettings();
    await ref.update(checkOutPatch(staffId: _session.staffId, uid: _session.uid, time: hhmm(now), checkOutBy: role.checkOut));
  }

  @override
  Future<void> saveRegularization(RegularizationDraft draft, {String? id}) async {
    final errors = draft.validate(isoDay(Clock.now()));
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    String? at;
    if (id != null) {
      final cur = await _session.col('staff_regularizations').doc(id).get();
      if (cur.exists && '${cur.data()?['status'] ?? 'Pending'}' != 'Pending') throw AppException(message: 'The office already decided this request.');
      at = cur.data()?['at'] as String?;
    }
    final docId = id ?? newRegularizationId();
    await _session.col('staff_regularizations').doc(docId).set(regularizationDoc(id: docId, draft: draft, staffId: _session.staffId, uid: _session.uid, at: at));
  }

  @override
  Future<void> withdrawRegularization(String id) => _session.col('staff_regularizations').doc(id).delete();
}
