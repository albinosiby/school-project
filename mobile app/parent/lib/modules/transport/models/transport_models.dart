import 'dart:math' as math;
import 'package:equatable/equatable.dart';

/// Parent notification preferences for the school bus (Track Live "notify me" toggles).
enum BusAlert { proximity, arrival, delay }

extension BusAlertX on BusAlert {
  String get title => switch (this) {
    BusAlert.proximity => 'Proximity Alert (500m)',
    BusAlert.arrival => 'Arrival at drop stop',
    BusAlert.delay => 'Delay alerts',
  };
  String get subtitle => switch (this) {
    BusAlert.proximity => 'Notify me when the bus is 500 m from the drop stop',
    BusAlert.arrival => 'Notify me when my child gets off the bus',
    BusAlert.delay => 'Notify me if the bus runs more than 10 mins late',
  };
}

class BusStop extends Equatable {
  const BusStop({
    required this.id,
    required this.name,
    required this.offsetMinutes,
    required this.km,
    this.isChildDrop = false,
  });
  final String id, name;

  /// Demo simulation only; school-backed stops have no timetable.
  final int offsetMinutes;

  /// Route distance from the campus (demo timetable only).
  final double km;
  final bool isChildDrop;

  @override
  List<Object?> get props => [id, name, offsetMinutes, km, isChildDrop];
}

class BusContact extends Equatable {
  const BusContact({
    required this.name,
    required this.role,
    required this.phone,
    this.rating,
  });
  final String name, role, phone;
  final double? rating;

  @override
  List<Object?> get props => [name, role, phone, rating];
}

/// Alerts on by default (until the guardian changes them on this device).
const defaultBusAlerts = {
  BusAlert.proximity: true,
  BusAlert.arrival: true,
  BusAlert.delay: false,
};

enum StopState { passed, next, upcoming }

/// [scheduled]: the trip has not started yet (nothing passed).
enum TripPhase { scheduled, inTransit, droppedOff, completed }

/// Morning (home -> school) or afternoon (school -> home) trip (data contract §14.3).
enum TripKind { pickup, drop }

/// `tr_trips.status`.
enum TripStatus { scheduled, active, completed }

/// The child's mark on the trip (`tr_attendance.marks`, §14.4).
enum BusMark { boarded, absent, dropped }

/// One of today's two trips of the child's bus (`par_transport.today.pickup` / `.drop`, contract 14.9).
class BusTripDay extends Equatable {
  const BusTripDay({
    required this.kind,
    this.status,
    this.startedAt,
    this.endedAt,
    this.mark,
    this.markAt,
  });
  final TripKind kind;

  /// Null when the crew have not opened the app today (no trip doc yet).
  final TripStatus? status;
  final DateTime? startedAt, endedAt;
  final BusMark? mark;
  final DateTime? markAt;

  @override
  List<Object?> get props => [kind, status, startedAt, endedAt, mark, markAt];
}

/// Live GPS of a bus (`tr_live/{busId}`, contract 14.10), shared by the bus crew's phone while a trip is active.
class BusLocation extends Equatable {
  const BusLocation({
    required this.busId,
    required this.active,
    this.lat,
    this.lng,
    this.heading,
    this.speed,
    this.accuracy,
    this.at,
    this.tripKind,
  });

  /// Older than this, the position is not shown as live (the phone lost signal or the app was closed).
  static const staleAfter = Duration(minutes: 2);

  final String busId;

  /// False once the trip has ended.
  final bool active;
  final double? lat, lng;

  /// Degrees clockwise from north; null when unknown.
  final double? heading;

  /// Metres per second; null when unknown.
  final double? speed;

  /// Horizontal accuracy in metres.
  final double? accuracy;

  /// When the phone took the fix.
  final DateTime? at;
  final TripKind? tripKind;

  bool get hasPosition => lat != null && lng != null;

  /// Shown on the map as the bus's live position: an active trip with a fix of the last [staleAfter].
  bool isLive(DateTime now) =>
      active && hasPosition && at != null && now.difference(at!) <= staleAfter;

  /// Active, but no fix for longer than [staleAfter].
  bool isStale(DateTime now) => active && !isLive(now);

  int? get speedKmh =>
      speed == null || speed! < 0 ? null : (speed! * 3.6).round();

  @override
  List<Object?> get props => [
    busId,
    active,
    lat,
    lng,
    heading,
    speed,
    accuracy,
    at,
    tripKind,
  ];
}

/// The trip of the child's bus. The demo carries a fixed timetable ([elapsedMinutes] since departure) for the ETA copy;
/// the school backend ([statusOnly]) uses recorded trip status and marks only. Live GPS is separate ([BusLocation]).
class BusTrip extends Equatable {
  const BusTrip({
    required this.childId,
    required this.busNo,
    required this.route,
    required this.vehicleNo,
    required this.safety,
    required this.driver,
    required this.attendant,
    required this.departedAt,
    required this.elapsedMinutes,
    required this.stops,
    required this.seat,
    required this.boardedAt,
    required this.alerts,
    this.kind = TripKind.drop,
    this.status = TripStatus.active,
    this.mark,
    this.markAt,
    this.statusOnly = false,
    this.busId = '',
    this.days = const [],
  });

  /// The child has no school bus (no `par_transport` doc): Track Live and Home show an empty state.
  const BusTrip.notOnBus(this.childId)
    : busNo = '',
      route = '',
      vehicleNo = '',
      safety = '',
      seat = '',
      driver = const BusContact(name: '', role: 'Driver', phone: ''),
      attendant = const BusContact(name: '', role: 'Bus attendant', phone: ''),
      departedAt = null,
      boardedAt = null,
      elapsedMinutes = 0,
      stops = const [],
      alerts = const {},
      kind = TripKind.drop,
      status = TripStatus.scheduled,
      mark = null,
      markAt = null,
      statusOnly = true,
      busId = '',
      days = const [];

  final String childId, busNo, route, vehicleNo, safety;

  /// Empty when the school does not allot seats.
  final String seat;
  final BusContact driver, attendant;
  final DateTime? departedAt;

  /// When the child tapped in / was marked boarded; null when not known.
  final DateTime? boardedAt;
  final double elapsedMinutes;
  final List<BusStop> stops;
  final Map<BusAlert, bool> alerts;
  final TripKind kind;
  final TripStatus status;
  final BusMark? mark;
  final DateTime? markAt;

  /// School feed without a timetable: show only recorded trip status and marks (no ETA).
  final bool statusOnly;

  /// `tr_buses` id: the key of the live location (`tr_live/{busId}`).
  final String busId;

  /// Today's pickup and drop trips (in that order), for the trip status card.
  final List<BusTripDay> days;

  /// False for [BusTrip.notOnBus].
  bool get onBus => stops.isNotEmpty;

  bool alertOn(BusAlert a) => alerts[a] ?? false;

  /// "pickup" / "drop": the child's stop on this trip.
  String get stopWord => kind == TripKind.pickup ? 'pickup' : 'drop';

  /// The bus has reached (or passed) [s]; nothing has passed before the trip starts.
  bool isPassed(BusStop s) =>
      !statusOnly &&
      status != TripStatus.scheduled &&
      s.offsetMinutes <= elapsedMinutes;

  /// Only the demo has route distances; school data contains ordered stop names.
  bool get hasDistance => stops.any((s) => s.km > 0);

  BusStop get origin => stops.first;
  BusStop get terminus => stops.last;
  BusStop get dropStop =>
      stops.firstWhere((s) => s.isChildDrop, orElse: () => stops.last);
  int get dropIndex => stops.indexOf(dropStop);

  DateTime? timeAt(BusStop s) => statusOnly || departedAt == null
      ? null
      : departedAt!.add(Duration(minutes: s.offsetMinutes));
  DateTime? get dropEta => timeAt(dropStop);

  StopState stateOf(BusStop s) => isPassed(s)
      ? StopState.passed
      : (s == nextStop ? StopState.next : StopState.upcoming);

  BusStop? get nextStop {
    if (statusOnly) return null;
    for (final s in stops) {
      if (!isPassed(s)) return s;
    }
    return null;
  }

  /// Index of the last passed stop (segment start).
  int get _segment {
    var i = 0;
    for (var k = 0; k < stops.length; k++) {
      if (isPassed(stops[k])) i = k;
    }
    return i;
  }

  /// 0..1 progress inside the current segment.
  double get _segmentT {
    if (statusOnly || status == TripStatus.scheduled) return 0;
    final i = _segment;
    if (i >= stops.length - 1) return 0;
    final a = stops[i].offsetMinutes, b = stops[i + 1].offsetMinutes;
    return ((elapsedMinutes - a) / (b - a)).clamp(0, 1).toDouble();
  }

  double get kmTravelled {
    final i = _segment;
    if (i >= stops.length - 1) return terminus.km;
    return stops[i].km + (stops[i + 1].km - stops[i].km) * _segmentT;
  }

  double get kmToDrop => math.max(0, dropStop.km - kmTravelled);
  int? get minutesToDrop => statusOnly
      ? null
      : math.max(0, (dropStop.offsetMinutes - elapsedMinutes).ceil());
  int? get minutesToNext => nextStop == null
      ? null
      : math.max(1, (nextStop!.offsetMinutes - elapsedMinutes).ceil());

  /// Stops still ahead up to and including the child's drop.
  int get stopsToDrop =>
      stops.take(dropIndex + 1).where((s) => !isPassed(s)).length;

  /// 0..1 of the way from the first stop to the child's stop (by distance, else by the schedule).
  double get progressToDrop {
    if (statusOnly) return mark == BusMark.dropped ? 1 : 0;
    if (status == TripStatus.scheduled) return 0;
    if (!hasDistance) {
      final to = dropStop.offsetMinutes;
      return to <= 0
          ? (isPassed(dropStop) ? 1 : 0)
          : (elapsedMinutes / to).clamp(0, 1).toDouble();
    }
    return dropStop.km == 0
        ? 1
        : (kmTravelled / dropStop.km).clamp(0, 1).toDouble();
  }

  TripPhase get phase {
    if (status == TripStatus.completed) return TripPhase.completed;
    if (statusOnly) {
      if (mark == BusMark.dropped) return TripPhase.droppedOff;
      return status == TripStatus.scheduled
          ? TripPhase.scheduled
          : TripPhase.inTransit;
    }
    return status == TripStatus.scheduled
        ? TripPhase.scheduled
        : elapsedMinutes >= terminus.offsetMinutes
        ? TripPhase.completed
        : isPassed(dropStop)
        ? TripPhase.droppedOff
        : TripPhase.inTransit;
  }

  BusTrip copyWith({double? elapsedMinutes, Map<BusAlert, bool>? alerts}) =>
      BusTrip(
        childId: childId,
        busNo: busNo,
        route: route,
        vehicleNo: vehicleNo,
        safety: safety,
        driver: driver,
        attendant: attendant,
        departedAt: departedAt,
        elapsedMinutes: elapsedMinutes ?? this.elapsedMinutes,
        stops: stops,
        seat: seat,
        boardedAt: boardedAt,
        alerts: alerts ?? this.alerts,
        kind: kind,
        status: status,
        mark: mark,
        markAt: markAt,
        statusOnly: statusOnly,
        busId: busId,
        days: days,
      );

  @override
  List<Object?> get props => [
    childId,
    busNo,
    route,
    vehicleNo,
    safety,
    seat,
    driver,
    attendant,
    departedAt,
    boardedAt,
    elapsedMinutes,
    stops,
    alerts,
    kind,
    status,
    mark,
    markAt,
    statusOnly,
    busId,
    days,
  ];
}

/// RFID badge tap at the school gate.
class GateEntry extends Equatable {
  const GateEntry({required this.at, required this.gate});
  final DateTime at;
  final String gate;

  @override
  List<Object?> get props => [at, gate];
}
