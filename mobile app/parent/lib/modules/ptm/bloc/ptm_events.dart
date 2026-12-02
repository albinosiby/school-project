import 'package:equatable/equatable.dart';
import '../models/ptm_models.dart';

export '../../../core/bloc/child_data_bloc.dart' show ChildDataEvent, LoadChildData, RefreshChildData;

/// Writes on meetings (handled by [PtmActionBloc]).
sealed class PtmActionEvent extends Equatable {
  const PtmActionEvent(this.childId);
  final String childId;
  @override
  List<Object?> get props => [childId];
}

/// Ask a teacher for a meeting; the teacher sets the time.
class RequestPtm extends PtmActionEvent {
  const RequestPtm({
    required String childId,
    this.teacherId,
    this.mode = MeetingMode.inPerson,
    this.agenda = '',
    this.preferred = '',
  }) : super(childId);
  final String? teacherId;
  final MeetingMode mode;
  final String agenda, preferred;
  @override
  List<Object?> get props => [childId, teacherId, mode, agenda, preferred];
}

/// Cancel a request or a scheduled meeting.
class CancelPtm extends PtmActionEvent {
  const CancelPtm({required String childId, required this.meetingId}) : super(childId);
  final String meetingId;
  @override
  List<Object?> get props => [childId, meetingId];
}

class JoinPtm extends PtmActionEvent {
  const JoinPtm({required String childId, required this.meetingId}) : super(childId);
  final String meetingId;
  @override
  List<Object?> get props => [childId, meetingId];
}

/// Clears a finished action (after the screen showed its result).
class ResetPtmAction extends PtmActionEvent {
  const ResetPtmAction() : super('');
}
