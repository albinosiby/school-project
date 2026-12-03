import 'dart:async';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/staff_session.dart';
import '../../profile/models/profile_models.dart' show RoleSettings;
import '../models/staff_leave_models.dart';
import 'staff_leave_repository_interface.dart';

/// Own `staff_leaves` + the `approvals` mirror + private `lm_withdrawn` copies (contract 12.2, staff portal section 3).
class FirebaseStaffLeaveRepository implements IStaffLeaveRepository {
  FirebaseStaffLeaveRepository(this._session);
  final StaffSession _session;

  @override
  Stream<LeaveOverview> watch() => _session.whenReady(() {
    final staffId = _session.staffId;
    final live = _session.col('staff_leaves').where('staffId', isEqualTo: staffId).snapshots().map((q) => [for (final d in q.docs) StaffLeave.fromJson(d.data(), id: d.id)]);
    final withdrawn = _session.col('lm_withdrawn').where('teacherId', isEqualTo: staffId).snapshots().map(
      (q) => [for (final d in q.docs) StaffLeave.fromJson(d.data(), id: d.id, status: 'Cancelled')],
    );
    final policy = _session.col('set_leave_policy').doc('policy').snapshots().map((s) => LeavePolicy.fromJson(s.data()));
    return combineLatestAll([live, withdrawn, policy, _session.watchRoleSettings()]).map((v) {
      final l = v[0] as List<StaffLeave>;
      final ids = {for (final x in l) x.id};
      final all = [...l, for (final w in v[1] as List<StaffLeave>) if (!ids.contains(w.id)) w]..sort((a, b) => b.createdAt.compareTo(a.createdAt));
      return LeaveOverview(policy: (v[2] as LeavePolicy).withQuota((v[3] as RoleSettings).leaveQuota), leaves: all);
    });
  });

  Future<LeaveOverview> _current() async {
    final staffId = _session.staffId;
    final q = await _session.col('staff_leaves').where('staffId', isEqualTo: staffId).get();
    final p = await _session.col('set_leave_policy').doc('policy').get();
    final role = await _session.roleSettings();
    return LeaveOverview(policy: LeavePolicy.fromJson(p.data()).withQuota(role.leaveQuota), leaves: [for (final d in q.docs) StaffLeave.fromJson(d.data(), id: d.id)]);
  }

  @override
  Future<StaffLeave> apply(LeaveDraft draft) async {
    final errors = draft.validate(await _current());
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    final staffId = _session.staffId, uid = _session.uid;
    final id = newLeaveId();
    final createdAt = nowUtc();
    final doc = leaveDoc(id: id, draft: draft, staffId: staffId, uid: uid, createdAt: createdAt);
    final staff = (await _session.col('staff').doc(staffId).get()).data();
    await _session.col('staff_leaves').doc(id).set(doc);
    // the admin Approvals inbox row; same id convention as the web, so the admin web never duplicates it
    await _session.col('approvals').doc('lv_$id').set(leaveMirrorDoc(
      leaveId: id,
      type: draft.type,
      from: draft.from,
      to: draft.to,
      days: draft.days,
      reason: draft.reason.trim(),
      createdAt: createdAt,
      requester: '${staff?['name'] ?? _session.user?.name ?? staffId}',
      dept: '${staff?['department'] ?? 'Staff'}',
      uid: uid,
    ));
    return StaffLeave.fromJson(doc, id: id);
  }

  @override
  Future<void> withdraw(String id) async {
    final ref = _session.col('staff_leaves').doc(id);
    final cur = (await ref.get()).data();
    if (cur == null) throw AppException(message: 'This request no longer exists.');
    if ('${cur['status']}' != 'Pending') throw AppException(message: 'The office already decided this request.');
    await _session.col('lm_withdrawn').doc(id).set(withdrawnLeaveDoc(cur, staffId: _session.staffId, uid: _session.uid));
    await ref.delete();
  }
}
