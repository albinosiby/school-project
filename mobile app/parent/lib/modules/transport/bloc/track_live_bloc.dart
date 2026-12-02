import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/child_data_bloc.dart';
import '../models/transport_models.dart';
import '../repositories/transport_repository_interface.dart';
import 'track_live_events.dart';
import 'track_live_states.dart';

export 'track_live_events.dart';
export 'track_live_states.dart';

/// The selected child's bus: bus details, crew, today's trip status and the "notify me" alerts.
class TrackLiveBloc extends ChildDataBloc<BusTrip> {
  TrackLiveBloc(this._repo) : super(_repo.watchTrip) {
    on<ToggleBusAlert>((event, emit) {
      final id = state.childId;
      if (id != null) return _repo.setAlert(id, event.alert, event.enabled);
    });
  }

  final ITransportRepository _repo;
}

/// Live GPS of one bus (`tr_live/{busId}`). The repository stream is cache-first and keeps emitting as the bus moves;
/// a stream error keeps the last position (the screen marks it stale by its age) and only shows when there is none.
class BusLiveBloc extends Bloc<BusLiveEvent, BusLiveState> {
  BusLiveBloc(this._repo) : super(const BusLiveState()) {
    on<WatchBusLive>((event, emit) async {
      emit(BusLiveState(busId: event.busId));
      if (event.busId.isEmpty) {
        emit(BusLiveState(busId: event.busId, loading: false));
        return;
      }
      await emit.forEach<BusLocation?>(
        _repo.watchLive(event.busId),
        onData: (l) =>
            BusLiveState(busId: event.busId, loading: false, location: l),
        onError: (err, _) => BusLiveState(
          busId: event.busId,
          loading: false,
          location: state.location,
          error: state.location == null ? errorMessage(err) : null,
        ),
      );
    }, transformer: restartable());
  }

  final ITransportRepository _repo;
}
