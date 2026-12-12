import 'package:equatable/equatable.dart';

class GatePass extends Equatable {
  const GatePass({
    required this.id,
    required this.studentId,
    this.classId = '',
    this.classLabel = '',
    required this.name,
    required this.date,
    required this.time,
    this.returnTime = '',
    required this.reason,
    this.pickup = '',
    this.pickupPhone = '',
    this.status = 'Pending',
    this.at = '',
    this.decisionNote = '',
    this.decidedAt = '',
  });

  final String id, studentId, classId, classLabel, name, date, time, returnTime, reason, pickup, pickupPhone, status, at, decisionNote, decidedAt;
  bool get isPending => status == 'Pending';

  GatePass copyWith({
    String? date,
    String? time,
    String? returnTime,
    String? reason,
    String? pickup,
    String? pickupPhone,
    String? status,
  }) =>
      GatePass(
        id: id,
        studentId: studentId,
        classId: classId,
        classLabel: classLabel,
        name: name,
        date: date ?? this.date,
        time: time ?? this.time,
        returnTime: returnTime ?? this.returnTime,
        reason: reason ?? this.reason,
        pickup: pickup ?? this.pickup,
        pickupPhone: pickupPhone ?? this.pickupPhone,
        status: status ?? this.status,
        at: at,
        decisionNote: decisionNote,
        decidedAt: decidedAt,
      );

  @override
  List<Object?> get props => [id, studentId, classId, classLabel, name, date, time, returnTime, reason, pickup, pickupPhone, status, at, decisionNote, decidedAt];
}
