import 'package:equatable/equatable.dart';
import '../../../utils/helpers/clock.dart' show Clock;

/// `tr_crew_leaves/{id}` (contract 14.5).
class CrewLeave extends Equatable {
  const CrewLeave({
    required this.id,
    required this.crewId,
    required this.type,
    required this.from,
    required this.to,
    required this.reason,
    this.name = '',
    this.role = '',
    this.busId = '',
    this.status = 'Pending',
    this.appliedAt,
    this.decidedBy,
    this.decidedAt,
    this.decisionNote = '',
  });
  final String id, crewId, type, from, to, reason, name, role, busId, status, decisionNote;
  final DateTime? appliedAt, decidedAt;
  final String? decidedBy;

  static const types = ['Casual', 'Sick', 'Emergency', 'Other'];

  int get days => (DateTime.tryParse(to)?.difference(DateTime.tryParse(from) ?? Clock.now()).inDays ?? 0) + 1;
  bool get isPending => status == 'Pending';

  factory CrewLeave.fromJson(Map<String, dynamic> j, {String? id}) => CrewLeave(
    id: id ?? '${j['id'] ?? ''}', crewId: '${j['crewId'] ?? ''}', name: '${j['name'] ?? ''}', role: '${j['role'] ?? ''}',
    busId: '${j['busId'] ?? ''}', type: '${j['type'] ?? 'Casual'}', from: '${j['from'] ?? ''}', to: '${j['to'] ?? ''}',
    reason: '${j['reason'] ?? ''}', status: '${j['status'] ?? 'Pending'}',
    appliedAt: DateTime.tryParse('${j['appliedAt'] ?? ''}')?.toLocal(),
    decidedBy: j['decidedBy'] == null ? null : '${j['decidedBy']}',
    decidedAt: DateTime.tryParse('${j['decidedAt'] ?? ''}')?.toLocal(),
    decisionNote: '${j['decisionNote'] ?? ''}',
  );
  Map<String, dynamic> toJson() => {
    'id': id, 'crewId': crewId, 'name': name, 'role': role, 'busId': busId, 'type': type, 'from': from, 'to': to, 'days': days,
    'reason': reason, 'status': status, if (appliedAt != null) 'appliedAt': appliedAt!.toUtc().toIso8601String(),
    if (decidedBy != null) 'decidedBy': decidedBy, if (decidedAt != null) 'decidedAt': decidedAt!.toUtc().toIso8601String(),
    if (decisionNote.isNotEmpty) 'decisionNote': decisionNote,
  };

  @override
  List<Object?> get props => [id, crewId, type, from, to, reason, name, role, busId, status, appliedAt, decidedBy, decidedAt, decisionNote];
}

/// Days of one crew leave type taken this year against the role's quota (`staff_self.leaveQuota`).
class CrewLeaveBalance extends Equatable {
  const CrewLeaveBalance({required this.type, required this.used, required this.quota});
  final String type;
  final int used, quota;
  int get left => quota - used < 0 ? 0 : quota - used;
  @override
  List<Object?> get props => [type, used, quota];
}

/// One row per crew leave type that has a quota (in [CrewLeave.types] order, then any other quota keys): used = days of
/// Approved leaves of that type starting in [year]. Empty when the role sets no quota.
List<CrewLeaveBalance> crewLeaveBalance(Map<String, int> quota, List<CrewLeave> leaves, {required int year}) {
  final order = [...CrewLeave.types.where(quota.containsKey), ...quota.keys.where((k) => !CrewLeave.types.contains(k))];
  return [
    for (final type in order)
      CrewLeaveBalance(
        type: type,
        quota: quota[type]!,
        used: leaves
            .where((l) => l.status == 'Approved' && l.type == type && l.from.startsWith('$year-'))
            .fold<int>(0, (a, l) => a + (l.days < 0 ? 0 : l.days)),
      ),
  ];
}
