import 'package:equatable/equatable.dart';

class StaffGatePass extends Equatable {
  const StaffGatePass({
    required this.id,
    required this.staffId,
    required this.name,
    required this.date,
    required this.time,
    this.returnTime = '',
    required this.reason,
    this.status = 'Pending',
    this.at = '',
    this.decisionNote = '',
    this.decidedAt = '',
  });

  final String id, staffId, name, date, time, returnTime, reason, status, at, decisionNote, decidedAt;
  bool get isPending => status == 'Pending';

  StaffGatePass copyWith({String? date, String? time, String? returnTime, String? reason, String? status}) => StaffGatePass(
        id: id,
        staffId: staffId,
        name: name,
        date: date ?? this.date,
        time: time ?? this.time,
        returnTime: returnTime ?? this.returnTime,
        reason: reason ?? this.reason,
        status: status ?? this.status,
        at: at,
        decisionNote: decisionNote,
        decidedAt: decidedAt,
      );

  @override
  List<Object?> get props => [id, staffId, name, date, time, returnTime, reason, status, at, decisionNote, decidedAt];
}
