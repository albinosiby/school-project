import 'dart:async';
import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/transport_models.dart';
import 'transport_demo_data.dart';
import 'transport_repository_interface.dart';

/// In-memory bus feed for the demo backend. The trip (bus, crew, today's status) is fixed; the live location
/// ([watchLive]) moves the bus along [TransportDemoData.livePath] one point every [liveTick], as the crew's phone would.
class MockTransportRepository implements ITransportRepository {
  MockTransportRepository(this._cache, {DateTime Function()? clock})
    : _clock = clock ?? DateTime.now,
      _departedAt = (clock ?? DateTime.now)().subtract(
        Duration(minutes: TransportDemoData.startElapsedMinutes.round()),
      );

  /// How often the demo bus moves to its next point; null keeps it at its current point (tests).
  static Duration? liveTick = const Duration(seconds: 5);

  final CacheService _cache;
  final DateTime Function() _clock;
  final DateTime _departedAt;
  final Map<String, Map<BusAlert, bool>> _alerts = {};
  final _changes = StreamController<void>.broadcast();
  int _point = 0;

  /// Index of the demo bus on [TransportDemoData.livePath].
  int get livePoint => _point;

  BusTrip _build(String childId) => BusTrip(
    childId: childId,
    busId: TransportDemoData.busId,
    busNo: TransportDemoData.busNo,
    route: TransportDemoData.route,
    vehicleNo: TransportDemoData.vehicleNo,
    safety: TransportDemoData.safety,
    driver: TransportDemoData.driver,
    attendant: TransportDemoData.attendant,
    departedAt: _departedAt,
    elapsedMinutes: TransportDemoData.startElapsedMinutes,
    stops: TransportDemoData.stops,
    seat: TransportDemoData.seatOf(childId),
    boardedAt: _departedAt.subtract(const Duration(minutes: 3)),
    alerts: Map.unmodifiable({
      ...TransportDemoData.defaultAlerts,
      ...?_alerts[childId],
    }),
    days: TransportDemoData.days(_departedAt),
  );

  @override
  Stream<BusTrip> watchTrip(String childId) => cacheFirst(
    cache: _cache,
    key: 'transport:$childId',
    fetch: () async {
      await MockLatency.wait();
      return _build(childId);
    },
    refetch: () async => _build(childId),
    refreshOn: _changes.stream,
  );

  BusLocation _location(String busId) {
    final p = TransportDemoData.livePath[_point];
    final next = TransportDemoData
        .livePath[(_point + 1) % TransportDemoData.livePath.length];
    return BusLocation(
      busId: busId,
      active: true,
      lat: p.lat,
      lng: p.lng,
      heading: TransportDemoData.bearing(p, next),
      speed: 7.5,
      accuracy: 8,
      at: _clock(),
      tripKind: TripKind.drop,
    );
  }

  /// Moves the demo bus to its next point (each [liveTick]; tests may call it directly).
  void advanceLive() {
    _point = (_point + 1) % TransportDemoData.livePath.length;
  }

  @override
  Stream<BusLocation?> watchLive(String busId) {
    if (busId != TransportDemoData.busId) return Stream.value(null);
    late final StreamController<BusLocation?> out;
    Timer? timer;
    out = StreamController<BusLocation?>(
      onListen: () async {
        await MockLatency.wait();
        if (out.isClosed) return;
        out.add(_location(busId));
        final every = liveTick;
        if (every != null) {
          timer = Timer.periodic(every, (_) {
            advanceLive();
            out.add(_location(busId));
          });
        }
      },
      onCancel: () {
        timer?.cancel();
        return out.close();
      },
    );
    return out.stream;
  }

  @override
  Future<void> setAlert(String childId, BusAlert alert, bool enabled) async {
    (_alerts[childId] ??= {})[alert] = enabled;
    _changes.add(null);
  }

  @override
  Future<GateEntry?> gateEntryOn(String childId, DateTime day) async =>
      TransportDemoData.gateEntry(childId, day);
}
