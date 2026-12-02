import 'dart:async';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../utils/services/location_service.dart';
import '../../trips/models/trip_models.dart';
import '../../trips/repositories/trip_repository_interface.dart';
import '../models/live_location_models.dart';
import '../repositories/live_location_repository_interface.dart';

sealed class LiveShareEvent extends Equatable {
  const LiveShareEvent();
  @override
  List<Object?> get props => [];
}

/// The trip screen shows [trip]: share the location while it is active (no-op when already sharing it).
class LiveShareTrip extends LiveShareEvent {
  const LiveShareTrip(this.trip);
  final Trip trip;
  @override
  List<Object?> get props => [trip.id, trip.status];
}

/// The crew member read the explanation and tapped "Allow location" (or "Try again").
class LiveShareAllow extends LiveShareEvent {
  const LiveShareAllow();
}

/// Open the app's settings (permission denied for good) or the location settings (GPS off).
class LiveShareOpenSettings extends LiveShareEvent {
  const LiveShareOpenSettings();
}

/// Stop sharing: sign-out or the app is closing.
class LiveShareStop extends LiveShareEvent {
  const LiveShareStop();
}

class _TripChanged extends LiveShareEvent {
  const _TripChanged(this.trip);
  final Trip? trip;
  @override
  List<Object?> get props => [trip];
}

class _FixArrived extends LiveShareEvent {
  const _FixArrived(this.fix);
  final LiveFix fix;
  @override
  List<Object?> get props => [fix];
}

class _ShareFailed extends LiveShareEvent {
  const _ShareFailed(this.message);
  final String message;
  @override
  List<Object?> get props => [message];
}

/// Shares the phone's GPS as the bus's live location (`tr_live/{busId}`, contract 14.10) while a trip of the crew
/// member's bus is active. One instance for the whole app: it keeps sharing when the crew leave the trip screen, follows
/// the trip (so an end by the partner stops it too) and writes `active: false` when the trip ends, on sign-out and when the
/// app closes. Foreground only.
class LiveShareBloc extends Bloc<LiveShareEvent, LiveShareState> {
  LiveShareBloc(this._location, this._live, this._trips, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now,
      super(const LiveShareState()) {
    on<LiveShareTrip>(_onTrip);
    on<LiveShareAllow>(_onAllow);
    on<LiveShareOpenSettings>((e, emit) async {
      final why = switch (state.status) {
        LiveShareStatus.serviceOff => LocationAccess.serviceOff,
        _ => LocationAccess.deniedForever,
      };
      await _location.openSettings(why);
    });
    on<LiveShareStop>((e, emit) => _stop(emit));
    on<_TripChanged>((e, emit) async {
      final t = e.trip;
      if (t == null || !t.isActive) {
        await _stop(emit);
      } else {
        _trip = t;
      }
    });
    on<_FixArrived>(_onFix);
    on<_ShareFailed>((e, emit) {
      if (_trip != null) emit(state.copyWith(status: LiveShareStatus.error, error: e.message));
    });
  }

  final ILocationService _location;
  final ILiveLocationRepository _live;
  final ITripRepository _trips;
  final DateTime Function() _clock;

  Trip? _trip;
  StreamSubscription<LiveFix>? _fixes;
  StreamSubscription<List<Trip>>? _tripSub;
  LiveFix? _lastSent;

  Future<void> _onTrip(LiveShareTrip e, Emitter<LiveShareState> emit) async {
    final t = e.trip;
    if (!t.isActive) {
      if (_trip?.id == t.id) await _stop(emit);
      return;
    }
    // already following this trip (sharing, or waiting for the crew member's answer)
    if (_trip?.id == t.id && state.status != LiveShareStatus.off && state.status != LiveShareStatus.error) {
      _trip = t;
      return;
    }
    if (_trip != null && _trip!.id != t.id) await _stop(emit);
    _trip = t;
    _cancel(_tripSub);
    _tripSub = _trips
        .watchDay(t.busId, t.date)
        .listen((day) => add(_TripChanged(day.where((x) => x.id == t.id).firstOrNull)), onError: (_) {});
    emit(LiveShareState(status: LiveShareStatus.starting, tripId: t.id));
    await _begin(await _location.check(), emit, asked: false);
  }

  Future<void> _onAllow(LiveShareAllow e, Emitter<LiveShareState> emit) async {
    if (_trip == null) return;
    await _begin(await _location.request(), emit, asked: true);
  }

  Future<void> _begin(LocationAccess access, Emitter<LiveShareState> emit, {required bool asked}) async {
    final t = _trip;
    if (t == null) return;
    switch (access) {
      case LocationAccess.granted:
        emit(LiveShareState(status: LiveShareStatus.starting, tripId: t.id, lastSentAt: state.lastSentAt, sent: state.sent));
        _cancel(_fixes);
        _fixes = _location.watch().listen((f) => add(_FixArrived(f)), onError: (Object err) => add(const _ShareFailed('Could not read the GPS. Check that location is on.')));
      case LocationAccess.denied:
        emit(LiveShareState(status: asked ? LiveShareStatus.denied : LiveShareStatus.needsPermission, tripId: t.id));
      case LocationAccess.deniedForever:
        emit(LiveShareState(status: LiveShareStatus.deniedForever, tripId: t.id));
      case LocationAccess.serviceOff:
        emit(LiveShareState(status: LiveShareStatus.serviceOff, tripId: t.id));
    }
  }

  Future<void> _onFix(_FixArrived e, Emitter<LiveShareState> emit) async {
    final t = _trip;
    if (t == null || !t.isActive) return;
    final now = _clock();
    if (!LiveThrottle.shouldSend(fix: e.fix, last: _lastSent, lastSentAt: state.lastSentAt, now: now)) return;
    _lastSent = e.fix;
    emit(state.copyWith(status: LiveShareStatus.sharing, lastSentAt: now, sent: state.sent + 1));
    // Firestore queues the write offline, so do not wait for the server; a refusal shows on the card.
    unawaited(_live.publish(t, e.fix).catchError((Object _) => add(const _ShareFailed('Could not send the bus location. Retrying with the next position.'))));
  }

  Future<void> _stop(Emitter<LiveShareState> emit) async {
    final t = _trip;
    _trip = null;
    _lastSent = null;
    _cancel(_fixes);
    _fixes = null;
    _cancel(_tripSub);
    _tripSub = null;
    // only the phone that shared switches the bus off (a partner without permission leaves it alone)
    if (t != null && state.sent > 0) {
      unawaited(_live.stop(t).catchError((Object _) {}));
    }
    emit(const LiveShareState());
  }

  /// Not awaited: a cache-first stream's cancel can stay pending after a refresh, and nothing depends on it.
  static void _cancel(StreamSubscription<Object?>? s) {
    if (s != null) unawaited(s.cancel());
  }

  @override
  Future<void> close() async {
    final t = _trip;
    _cancel(_fixes);
    _cancel(_tripSub);
    if (t != null && state.sent > 0) unawaited(_live.stop(t).catchError((Object _) {}));
    return super.close();
  }
}
