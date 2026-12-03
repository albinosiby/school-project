import 'package:equatable/equatable.dart';
import '../../../utils/helpers/clock.dart';
import '../../staff_attendance/models/staff_attendance_models.dart' show staffStamp;

/// One type of `set_leave_policy/policy.types` (contract 12.2).
class LeaveType extends Equatable {
  const LeaveType({required this.id, required this.name, required this.type, required this.total});
  final String id, name, type;
  final int total;

  factory LeaveType.fromJson(Map<String, dynamic> j) => LeaveType(
    id: '${j['id'] ?? ''}',
    name: '${j['name'] ?? j['id'] ?? ''}',
    type: '${j['type'] ?? j['name'] ?? ''}',
    total: (j['total'] as num?)?.toInt() ?? int.tryParse('${j['total']}') ?? 0,
  );

  @override
  List<Object?> get props => [id, name, type, total];
}

/// Built-in yearly entitlement, used while the admin's policy doc is missing (same as the teacher app's `kLeavePolicy`).
const kDefaultLeaveTypes = [
  LeaveType(id: 'CL', name: 'Casual (CL)', type: 'Casual Leave', total: 12),
  LeaveType(id: 'ML', name: 'Medical (ML)', type: 'Medical Leave', total: 10),
  LeaveType(id: 'DL', name: 'Duty Leave (DL)', type: 'Duty Leave', total: 6),
  LeaveType(id: 'SDL', name: 'Special Duty (SDL)', type: 'Special Duty Leave', total: 5),
  LeaveType(id: 'AW', name: 'Academic Workshop (AW)', type: 'Academic Workshop', total: 6),
];

/// `set_leave_policy/policy`: the leave types (defaults when missing) and the office check-in deadline.
class LeavePolicy extends Equatable {
  const LeavePolicy({this.types = kDefaultLeaveTypes, this.checkInBy = '08:15'});
  final List<LeaveType> types;
  final String checkInBy;

  factory LeavePolicy.fromJson(Map<String, dynamic>? j) {
    final raw = j?['types'];
    final types = raw is List ? [for (final t in raw) if (t is Map) LeaveType.fromJson(Map<String, dynamic>.from(t))] : <LeaveType>[];
    final by = '${j?['checkInBy'] ?? ''}';
    return LeavePolicy(types: types.isEmpty ? kDefaultLeaveTypes : types, checkInBy: minutesOf(by) == null ? '08:15' : by);
  }

  /// The person's own entitlement: their role's quota for a type id (`staff_self.leaveQuota`) replaces that type's
  /// `total` (functions/rolePolicies.js `effectiveLeaveTotal`); types without an override keep the policy total.
  LeavePolicy withQuota(Map<String, int> quota) => quota.isEmpty
      ? this
      : LeavePolicy(
          checkInBy: checkInBy,
          types: [for (final t in types) quota[t.id] == null ? t : LeaveType(id: t.id, name: t.name, type: t.type, total: quota[t.id]!)],
        );

  @override
  List<Object?> get props => [types, checkInBy];
}

/// `staff_leaves/{id}` (or a withdrawn copy in `lm_withdrawn`, shown as Cancelled).
class StaffLeave extends Equatable {
  const StaffLeave({
    required this.id,
    required this.staffId,
    required this.type,
    required this.from,
    required this.to,
    required this.reason,
    this.days = 0,
    this.status = 'Pending',
    this.note = '',
    this.createdAt = '',
    this.decisionNote = '',
    this.decidedAt,
    this.withdrawnAt,
    this.raw = const {},
  });
  final String id, staffId, type, from, to, reason, status, note, createdAt, decisionNote;
  final double days;
  final String? decidedAt, withdrawnAt;

  /// The stored document (kept to write the withdrawn copy exactly as it was).
  final Map<String, dynamic> raw;

  bool get isPending => status == 'Pending';
  bool get counts => status == 'Approved' || status == 'Completed';
  bool covers(String date) => from.isNotEmpty && from.compareTo(date) <= 0 && (to.isEmpty ? from : to).compareTo(date) >= 0;
  String get range => to.isEmpty || to == from ? from : '$from to $to';

  factory StaffLeave.fromJson(Map<String, dynamic> j, {String? id, String? status}) {
    final from = '${j['from'] ?? j['start'] ?? ''}', to = '${j['to'] ?? j['end'] ?? ''}';
    return StaffLeave(
      id: id ?? '${j['id'] ?? ''}',
      staffId: '${j['staffId'] ?? j['teacherId'] ?? ''}',
      type: '${j['type'] ?? ''}',
      from: from,
      to: to,
      reason: '${j['reason'] ?? ''}',
      days: (j['days'] as num?)?.toDouble() ?? leaveDays(from, to.isEmpty ? from : to).toDouble(),
      status: status ?? '${j['status'] ?? 'Pending'}',
      note: '${j['note'] ?? ''}',
      createdAt: '${j['createdAt'] ?? j['at'] ?? ''}',
      decisionNote: '${j['decisionNote'] ?? ''}',
      decidedAt: '${j['decidedAt'] ?? ''}'.isEmpty ? null : '${j['decidedAt']}',
      withdrawnAt: '${j['withdrawnAt'] ?? ''}'.isEmpty ? null : '${j['withdrawnAt']}',
      raw: j,
    );
  }

  @override
  List<Object?> get props => [id, staffId, type, from, to, reason, days, status, note, createdAt, decisionNote, decidedAt, withdrawnAt];
}

/// Entitlement of one type with used = approved / completed days of that type (matched on `type`, case-insensitive).
class LeaveBalance extends Equatable {
  const LeaveBalance({required this.type, required this.used});
  final LeaveType type;
  final double used;
  double get left => (type.total - used).clamp(0, double.infinity).toDouble();
  @override
  List<Object?> get props => [type, used];
}

List<LeaveBalance> leaveBalance(List<LeaveType> types, List<StaffLeave> leaves) => [
  for (final t in types)
    LeaveBalance(
      type: t,
      used: leaves
          .where((l) => l.counts && l.type.trim().toLowerCase() == t.type.trim().toLowerCase())
          .fold<double>(0, (a, l) => a + (l.days > 0 ? l.days : leaveDays(l.from, l.to))),
    ),
];

/// Own leave requests (newest first), the policy and the balance.
class LeaveOverview extends Equatable {
  const LeaveOverview({required this.policy, required this.leaves});
  final LeavePolicy policy;
  final List<StaffLeave> leaves;

  List<LeaveBalance> get balance => leaveBalance(policy.types, leaves);
  StaffLeave? get nextPending => leaves.where((l) => l.isPending).firstOrNull;

  /// The approved leave that covers [date], or the next approved one from it.
  StaffLeave? upcomingFrom(String date) {
    final approved = leaves.where((l) => l.counts && (l.to.isEmpty ? l.from : l.to).compareTo(date) >= 0).toList()
      ..sort((a, b) => a.from.compareTo(b.from));
    return approved.firstOrNull;
  }

  @override
  List<Object?> get props => [policy, leaves];
}

/// Leave days from [from] to [to] inclusive, Sundays not counted (teacher app / portal `leaveDays`). 0 when invalid.
int leaveDays(String from, String to) {
  final a = _ymd(from), b = _ymd(to);
  if (a == null || b == null || b.isBefore(a)) return 0;
  var n = 0;
  for (var d = a; !d.isAfter(b); d = d.add(const Duration(days: 1))) {
    if (d.weekday != DateTime.sunday) n++;
  }
  return n;
}

DateTime? _ymd(String s) => RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(s) ? DateTime.utc(int.parse(s.substring(0, 4)), int.parse(s.substring(5, 7)), int.parse(s.substring(8, 10))) : null;

/// What the Apply Leave form collects.
class LeaveDraft extends Equatable {
  const LeaveDraft({required this.type, required this.from, required this.to, required this.reason, this.note = ''});
  final String type, from, to, reason, note;

  int get days => leaveDays(from, to);

  /// Portal `validateLeave`: valid dates, at least one non-Sunday, a reason of 10+ characters, within the quota, no overlap.
  Map<String, String> validate(LeaveOverview o) {
    final e = <String, String>{};
    bool ok(String s) => _ymd(s) != null;
    if (type.isEmpty) e['type'] = 'Pick a leave type';
    if (!ok(from)) e['from'] = 'Pick the first day of leave';
    if (!ok(to)) {
      e['to'] = 'Pick the last day of leave';
    } else if (ok(from) && to.compareTo(from) < 0) {
      e['to'] = 'End date cannot be before the start date';
    }
    final n = !e.containsKey('from') && !e.containsKey('to') ? days : 0;
    if (!e.containsKey('from') && !e.containsKey('to') && n == 0) e['to'] = 'Selected dates only include Sundays';
    if (reason.trim().length < 10) e['reason'] = 'Please give a reason (at least 10 characters)';
    if (!e.containsKey('to') && !e.containsKey('type')) {
      final quota = o.balance.where((b) => b.type.type == type).firstOrNull;
      if (quota != null && n > quota.left) e['to'] = 'Only ${_num(quota.left)} day(s) of $type available';
      if (o.leaves.any((l) => l.status != 'Rejected' && l.status != 'Cancelled' && l.from.isNotEmpty && l.from.compareTo(to) <= 0 && (l.to.isEmpty ? l.from : l.to).compareTo(from) >= 0)) {
        e['from'] = 'You already have leave on these dates';
      }
    }
    if (note.length > 2000) e['note'] = 'Keep the handover note under 2000 characters';
    return e;
  }

  @override
  List<Object?> get props => [type, from, to, reason, note];
}

String _num(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toStringAsFixed(1);

String newLeaveId() => 'lr_${Clock.now().microsecondsSinceEpoch.toRadixString(36)}';

/// `staff_leaves/{id}`: what the teacher app / portal write for a new request (keys limited by the rules' `validStaffLeave`).
Map<String, dynamic> leaveDoc({required String id, required LeaveDraft draft, required String staffId, required String uid, required String createdAt}) {
  final note = draft.note.trim();
  return {
    'id': id,
    'staffId': staffId,
    'from': draft.from,
    'to': draft.to,
    'start': draft.from,
    'end': draft.to,
    'type': draft.type,
    'days': draft.days,
    'coverage': 'Full Day',
    'reason': draft.reason.trim(),
    'handovers': <Object>[],
    if (note.isNotEmpty) 'note': note,
    'status': 'Pending',
    'createdAt': createdAt,
    ...staffStamp(staffId, uid),
  };
}

/// `approvals/lv_{leaveId}`: the admin Approvals inbox row of a leave (website `people/leaves.ts` `mirrorRow()`), written
/// with the same id convention so the admin web never duplicates it.
Map<String, dynamic> leaveMirrorDoc({
  required String leaveId,
  required String type,
  required String from,
  required String to,
  required num days,
  required String reason,
  required String createdAt,
  required String requester,
  required String dept,
  required String uid,
}) {
  final n = days > 0 ? days : leaveDays(from, to.isEmpty ? from : to);
  final tail = leaveId.length <= 6 ? leaveId : leaveId.substring(leaveId.length - 6);
  return {
    'id': 'lv_$leaveId',
    'requester': requester,
    'ref': 'LV-${tail.toUpperCase()}',
    'kind': 'leave',
    'dept': dept,
    'title': RegExp(r'leave$', caseSensitive: false).hasMatch(type) ? type : '${type.isEmpty ? 'Staff' : type} Leave',
    'detail': '$n day${n == 1 ? '' : 's'} · $from${to.isNotEmpty && to != from ? ' to $to' : ''}',
    'remark': reason.isEmpty ? '—' : reason,
    'submitted': createdAt.length >= 19 ? createdAt.substring(0, 19) : _nowLocal(),
    'urgency': 'Standard',
    'tone': 'neutral',
    'status': 'pending',
    'source': 'staff_leaves',
    'sourceId': leaveId,
    'updatedAt': nowUtc(),
    'updatedBy': uid,
  };
}

String _nowLocal() {
  final d = Clock.now();
  String p(int v) => v.toString().padLeft(2, '0');
  return '${isoDay(d)}T${p(d.hour)}:${p(d.minute)}:${p(d.second)}';
}

/// `lm_withdrawn/{id}`: the private copy kept when a pending request is withdrawn (status Cancelled + withdrawnAt).
Map<String, dynamic> withdrawnLeaveDoc(Map<String, dynamic> current, {required String staffId, required String uid}) => {
  ...current,
  'status': 'Cancelled',
  'withdrawnAt': nowUtc(),
  ...staffStamp(staffId, uid),
};
