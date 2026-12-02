import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../models/meeting_request_models.dart';
import '../repositories/meeting_request_repository_interface.dart';
import 'engage_notice.dart';
import 'meeting_requests_events.dart';
import 'meeting_requests_states.dart';

/// Parent meeting requests addressed to the teacher: list them (cache first, then refreshes) and move them along.
class MeetingRequestsBloc extends Bloc<MeetingRequestsEvent, MeetingRequestsState> {
  MeetingRequestsBloc(this._repo) : super(const MeetingRequestsState()) {
    on<MeetingRequestsStarted>(_onStarted);
    on<MeetingRequestScheduled>(_onScheduled);
    on<MeetingRequestDeclined>(_onDeclined);
    on<MeetingRequestCancelled>(_onCancelled);
    on<MeetingRequestCompleted>(_onCompleted);
    on<MeetingCreated>(_onCreated);
  }

  final IMeetingRequestRepository _repo;

  Future<void> _onStarted(MeetingRequestsStarted e, Emitter<MeetingRequestsState> emit) async {
    if (state.status == EngageStatus.initial) emit(state.copyWith(status: EngageStatus.loading));
    await emit.forEach<List<MeetingRequest>>(
      _repo.watchAll(),
      onData: (rows) => state.copyWith(status: EngageStatus.loaded, requests: rows),
      // a failed refresh keeps the requests already shown; only an empty screen turns into an error
      onError: (err, _) => state.status == EngageStatus.loaded
          ? state
          : state.copyWith(
              status: EngageStatus.failure,
              error: err is AppException ? err.message : 'Could not load meeting requests.',
            ),
    );
  }

  String _who(String id) {
    final r = state.byId(id);
    return r == null ? 'The parent' : (r.parentName.isNotEmpty ? r.parentName : 'The parent of ${r.studentName}');
  }

  Future<void> _run(Emitter<MeetingRequestsState> emit, Future<void> Function() action, String done) async {
    try {
      await action();
      emit(state.copyWith(notice: Notice.next(state.notice, done)));
    } on AppException catch (err) {
      emit(state.copyWith(notice: Notice.next(state.notice, err.message, error: true)));
    } catch (_) {
      emit(state.copyWith(notice: Notice.next(state.notice, 'Could not save the meeting. Try again.', error: true)));
    }
  }

  Future<void> _onScheduled(MeetingRequestScheduled e, Emitter<MeetingRequestsState> emit) {
    final again = state.byId(e.id)?.isScheduled ?? false;
    final who = _who(e.id);
    return _run(
      emit,
      () => _repo.schedule(e.id, e.draft),
      again ? 'Meeting rescheduled. $who gets a notification.' : 'Meeting scheduled. $who gets a notification.',
    );
  }

  Future<void> _onDeclined(MeetingRequestDeclined e, Emitter<MeetingRequestsState> emit) =>
      _run(emit, () => _repo.decline(e.id, e.reason), 'Request declined');

  Future<void> _onCancelled(MeetingRequestCancelled e, Emitter<MeetingRequestsState> emit) =>
      _run(emit, () => _repo.cancel(e.id, e.reason), 'Meeting cancelled');

  Future<void> _onCompleted(MeetingRequestCompleted e, Emitter<MeetingRequestsState> emit) =>
      _run(emit, () => _repo.complete(e.id, minutes: e.minutes), 'Meeting marked as done');

  Future<void> _onCreated(MeetingCreated e, Emitter<MeetingRequestsState> emit) => _run(
    emit,
    () => _repo.create(e.draft),
    'Meeting scheduled. ${e.draft.studentName.isEmpty ? 'The parents' : '${e.draft.studentName}\'s parents'} get a notification.',
  );
}
