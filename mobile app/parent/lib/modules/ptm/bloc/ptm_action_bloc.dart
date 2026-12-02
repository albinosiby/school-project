import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/child_data_bloc.dart' show errorMessage;
import '../repositories/ptm_repository_interface.dart';
import 'ptm_events.dart';
import 'ptm_states.dart';

/// Request / cancel / join a parent-teacher meeting. Validation lives here, not in the widgets.
class PtmActionBloc extends Bloc<PtmActionEvent, PtmActionState> {
  PtmActionBloc(this._repo) : super(const PtmActionState()) {
    on<RequestPtm>(_request);
    on<CancelPtm>(_cancel);
    on<JoinPtm>(_join);
    on<ResetPtmAction>((_, emit) => emit(const PtmActionState()));
  }

  final IPtmRepository _repo;

  /// Limits of data contract §13.7a.
  static const maxAgenda = 1000, maxPreferred = 200;

  /// Field errors of a request (empty when it can be sent).
  static Map<String, String> validate({String? teacherId, required String agenda, required String preferred}) {
    final a = agenda.trim(), p = preferred.trim();
    return {
      if (teacherId == null || teacherId.isEmpty) 'teacher': 'Choose a teacher.',
      if (a.isEmpty) 'agenda': 'Tell the teacher what you would like to discuss.',
      if (a.length > maxAgenda) 'agenda': 'Keep the agenda under $maxAgenda characters.',
      if (p.length > maxPreferred) 'preferred': 'Keep this under $maxPreferred characters.',
    };
  }

  Future<void> _request(RequestPtm e, Emitter<PtmActionState> emit) async {
    final errors = validate(teacherId: e.teacherId, agenda: e.agenda, preferred: e.preferred);
    if (errors.isNotEmpty) {
      return emit(PtmActionState(status: PtmActionStatus.failure, action: PtmAction.request, errors: errors));
    }
    emit(const PtmActionState(status: PtmActionStatus.submitting, action: PtmAction.request));
    try {
      final m = await _repo.request(
        childId: e.childId,
        teacherId: e.teacherId!,
        mode: e.mode,
        agenda: e.agenda.trim(),
        preferred: e.preferred.trim().isEmpty ? null : e.preferred.trim(),
      );
      emit(PtmActionState(status: PtmActionStatus.success, action: PtmAction.request, meeting: m));
    } catch (err) {
      emit(PtmActionState(status: PtmActionStatus.failure, action: PtmAction.request, error: errorMessage(err)));
    }
  }

  Future<void> _cancel(CancelPtm e, Emitter<PtmActionState> emit) async {
    emit(const PtmActionState(status: PtmActionStatus.submitting, action: PtmAction.cancel));
    try {
      await _repo.cancel(childId: e.childId, meetingId: e.meetingId);
      emit(const PtmActionState(status: PtmActionStatus.success, action: PtmAction.cancel));
    } catch (err) {
      emit(PtmActionState(status: PtmActionStatus.failure, action: PtmAction.cancel, error: errorMessage(err)));
    }
  }

  Future<void> _join(JoinPtm e, Emitter<PtmActionState> emit) async {
    try {
      await _repo.recordJoin(childId: e.childId, meetingId: e.meetingId);
    } catch (_) {
      // Recording the click must never block joining.
    }
  }
}
