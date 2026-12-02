import 'dart:math' as math;
import '../../../di/demo_data.dart';
import '../../../utils/helpers/date_helper.dart';
import '../models/transport_models.dart';

/// Demo bus data: both children ride Bus #14 (Route 4B) home in the afternoon.
class TransportDemoData {
  TransportDemoData._();

  static const busId = 'bus_01';
  static const busNo = '14';
  static const route = '4B';
  static const vehicleNo = 'DL-01-AB-4092';
  static const safety = '42-seater AC'; // par_transport.model

  /// Minutes since departure when the app starts: the bus is between stops, 12 mins from the drop.
  static const startElapsedMinutes = 30.0;

  static const driver = BusContact(
    name: 'Mr. Rajesh Kumar',
    role: 'Driver',
    phone: '+91 98100 44092',
    rating: 4.9,
  );
  static const attendant = BusContact(
    name: 'Ms. Sunita Devi',
    role: 'Bus attendant',
    phone: '+91 98100 27731',
  );

  static const stops = [
    BusStop(
      id: 'st_campus',
      name: 'Greenfield Campus',
      offsetMinutes: 0,
      km: 0,
    ),
    BusStop(
      id: 'st_moti',
      name: 'Moti Bagh Crossing',
      offsetMinutes: 10,
      km: 2.6,
    ),
    BusStop(id: 'st_s9', name: 'Sector 9 Crossing', offsetMinutes: 22, km: 5.1),
    BusStop(id: 'st_s12', name: 'Sector 12 Market', offsetMinutes: 34, km: 7.6),
    BusStop(
      id: 'st_s14',
      name: 'Sector 14 Main Gate',
      offsetMinutes: 42,
      km: 9.1,
      isChildDrop: true,
    ),
    BusStop(
      id: 'st_s16',
      name: 'Sector 16 Terminus',
      offsetMinutes: 55,
      km: 11.5,
    ),
  ];

  /// Points the demo bus drives through (south Delhi), as the crew's phone would report them.
  static const livePath = <({double lat, double lng})>[
    (lat: 28.5672, lng: 77.2436),
    (lat: 28.5689, lng: 77.2411),
    (lat: 28.5706, lng: 77.2383),
    (lat: 28.5724, lng: 77.2357),
    (lat: 28.5745, lng: 77.2334),
    (lat: 28.5767, lng: 77.2312),
  ];

  /// Compass bearing (degrees) from [a] to [b].
  static double bearing(
    ({double lat, double lng}) a,
    ({double lat, double lng}) b,
  ) {
    double rad(double d) => d * math.pi / 180;
    final dl = rad(b.lng - a.lng);
    final y = math.sin(dl) * math.cos(rad(b.lat));
    final x =
        math.cos(rad(a.lat)) * math.sin(rad(b.lat)) -
        math.sin(rad(a.lat)) * math.cos(rad(b.lat)) * math.cos(dl);
    return (math.atan2(y, x) * 180 / math.pi + 360) % 360;
  }

  /// Today in the demo: the morning pickup is over (the child reached school), the drop trip is on the way.
  static List<BusTripDay> days(DateTime dropStartedAt) {
    final d = dateOnly(dropStartedAt);
    return [
      BusTripDay(
        kind: TripKind.pickup,
        status: TripStatus.completed,
        startedAt: d.add(const Duration(hours: 7, minutes: 5)),
        endedAt: d.add(const Duration(hours: 7, minutes: 52)),
        mark: BusMark.dropped,
        markAt: d.add(const Duration(hours: 7, minutes: 52)),
      ),
      BusTripDay(
        kind: TripKind.drop,
        status: TripStatus.active,
        startedAt: dropStartedAt,
        mark: BusMark.boarded,
        markAt: dropStartedAt.subtract(const Duration(minutes: 3)),
      ),
    ];
  }

  static String seatOf(String childId) =>
      childId == DemoData.aarav.id ? '#14B' : '#09A';

  static const defaultAlerts = defaultBusAlerts;

  /// Morning RFID taps: Aarav tapped in at 08:05 on school days; Ananya has no tap today.
  static GateEntry? gateEntry(String childId, DateTime day) {
    if (day.weekday > DateTime.friday) return null;
    if (childId != DemoData.aarav.id && sameDay(day, DateTime.now())) {
      return null;
    }
    return GateEntry(
      at: dateOnly(day).add(const Duration(hours: 8, minutes: 5)),
      gate: 'Gate 2 North',
    );
  }
}
