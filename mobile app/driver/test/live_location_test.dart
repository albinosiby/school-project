import 'dart:async';
import 'package:driver_app/config/routes/routes.dart';
import 'package:driver_app/di/demo_data.dart';
import 'package:driver_app/di/injection.dart';
import 'package:driver_app/di/mock_repositories.dart';
import 'package:driver_app/modules/live_location/bloc/live_share_bloc.dart';
import 'package:driver_app/modules/live_location/models/live_location_models.dart';
import 'package:driver_app/modules/live_location/repositories/firebase_live_location_repository.dart';
import 'package:driver_app/modules/live_location/repositories/live_location_repository_interface.dart';
import 'package:driver_app/modules/live_location/screens/widgets/live_share_card.dart';
import 'package:driver_app/modules/trips/models/trip_models.dart';
import 'package:driver_app/modules/trips/repositories/trip_repository_interface.dart';
import 'package:driver_app/utils/services/firebase/crew_session.dart';
import 'package:driver_app/utils/services/location_service.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'helpers/pump_app.dart';

const _date = '2026-12-02';
final _trip = Trip(
  id: Trip.idFor(_date, 'bus_01', TripKind.pickup),
  busId: 'bus_01',
  bus: 'Bus 14',
  date: _date,
  kind: TripKind.pickup,
  status: TripStatus.active,
);
LiveFix _fix(double lat, DateTime at, {double? heading = 90, double? speed = 8}) =>
    LiveFix(lat: lat, lng: 77.2433, heading: heading, speed: speed, accuracy: 5, at: at);

/// The phone's GPS under test control.
class _FakeLocation implements ILocationService {
  LocationAccess access = LocationAccess.granted;
  LocationAccess onRequest = LocationAccess.granted;
  final fixes = StreamController<LiveFix>.broadcast();
  final opened = <LocationAccess>[];
  int requests = 0;

  @override
  Future<LocationAccess> check() async => access;
  @override
  Future<LocationAccess> request() async {
    requests++;
    return access = onRequest;
  }

  @override
  Stream<LiveFix> watch() => fixes.stream;
  @override
  Future<void> openSettings(LocationAccess why) async => opened.add(why);
}

class _RecordingLive implements ILiveLocationRepository {
  final published = <(Trip, LiveFix)>[];
  final stopped = <Trip>[];
  @override
  Future<void> publish(Trip trip, LiveFix fix) async => published.add((trip, fix));
  @override
  Future<void> stop(Trip trip) async => stopped.add(trip);
}

/// Today's trips of the bus as the crew's trip stream reports them.
class _FakeTrips implements ITripRepository {
  final day = StreamController<List<Trip>>.broadcast();
  @override
  Stream<List<Trip>> watchDay(String busId, String date) => day.stream;
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

Future<void> _flush() => Future<void>.delayed(const Duration(milliseconds: 5));

void main() {
  group('tr_live payload (contract 14.10)', () {
    final at = DateTime.utc(2026, 12, 2, 1, 30, 5);
    test('a fix: bus, trip, kind, position, time and crew; unknown numbers left out', () {
      expect(livePayload(_trip, _fix(28.5677, at), crewId: 'crw_001', by: 'Ramesh Kumar'), {
        'busId': 'bus_01',
        'bus': 'Bus 14',
        'tripId': '2026-12-02_bus_01_pickup',
        'kind': 'pickup',
        'active': true,
        'lat': 28.5677,
        'lng': 77.2433,
        'heading': 90.0,
        'speed': 8.0,
        'accuracy': 5.0,
        'at': '2026-12-02T01:30:05.000Z',
        'atMs': at.millisecondsSinceEpoch,
        'crewId': 'crw_001',
        'by': 'Ramesh Kumar',
      });
      final bare = livePayload(_trip, LiveFix(lat: 1, lng: 2, at: at, heading: -1, speed: -1), crewId: 'crw_002');
      expect(bare.keys, isNot(contains('heading')));
      expect(bare.keys, isNot(contains('speed')));
      expect(bare.keys, isNot(contains('accuracy')));
      expect(bare.keys, isNot(contains('by')));
      expect(bare.values, isNot(contains(null)));
    });

    test('stop: active false with the trip, no position', () {
      final p = liveStopPayload(_trip, at, crewId: 'crw_001');
      expect(p, {
        'busId': 'bus_01',
        'bus': 'Bus 14',
        'tripId': '2026-12-02_bus_01_pickup',
        'kind': 'pickup',
        'active': false,
        'at': '2026-12-02T01:30:05.000Z',
        'atMs': at.millisecondsSinceEpoch,
        'crewId': 'crw_001',
      });
    });

    test('Firestore: publish replaces the bus doc, stop keeps the last position', () async {
      final db = FakeFirebaseFirestore();
      final session = CrewSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: 'uid_d1')));
      await db.doc('users/uid_d1').set({'schoolId': 'sch_1', 'role': 'driver', 'crewId': 'crw_001'});
      await db.doc('schools/sch_1/tr_crew/crw_001').set({'name': 'Ramesh Kumar', 'role': 'driver', 'busId': 'bus_01'});
      await session.load();
      final repo = FirebaseLiveLocationRepository(session, clock: () => at.add(const Duration(minutes: 1)));
      await repo.publish(_trip, _fix(28.5, at));
      await repo.publish(_trip, _fix(28.6, at, heading: null));
      final doc = db.doc('schools/sch_1/tr_live/bus_01');
      var d = (await doc.get()).data()!;
      expect(d['lat'], 28.6);
      expect(d.containsKey('heading'), isFalse); // replaced, not merged
      expect(d['by'], 'Ramesh Kumar');
      expect(d['active'], isTrue);
      await repo.stop(_trip);
      d = (await doc.get()).data()!;
      expect(d['active'], isFalse);
      expect(d['lat'], 28.6);
      expect(d['atMs'], at.add(const Duration(minutes: 1)).millisecondsSinceEpoch);
    });
  });

  group('LiveThrottle: about every 12 s, or ~30 m, at most one per 3 s', () {
    final t0 = DateTime(2026, 12, 2, 7);
    final a = _fix(28.5, t0);
    bool send(LiveFix f, int secs) => LiveThrottle.shouldSend(fix: f, last: a, lastSentAt: t0, now: t0.add(Duration(seconds: secs)));
    test('first fix is sent', () => expect(LiveThrottle.shouldSend(fix: a, now: t0), isTrue));
    test('standing still: once 12 s have passed', () {
      expect(send(a, 5), isFalse);
      expect(send(a, 12), isTrue);
    });
    test('moving: after ~30 m once 3 s have passed', () {
      final moved = _fix(28.5004, t0); // ~44 m north
      expect(a.metresTo(moved), inInclusiveRange(40, 50));
      expect(send(moved, 1), isFalse);
      expect(send(moved, 4), isTrue);
      expect(send(_fix(28.5001, t0), 4), isFalse); // ~11 m
    });
  });

  group('LiveShareBloc', () {
    late _FakeLocation gps;
    late _RecordingLive live;
    late _FakeTrips trips;
    late DateTime now;
    late LiveShareBloc bloc;

    setUp(() {
      gps = _FakeLocation();
      live = _RecordingLive();
      trips = _FakeTrips();
      now = DateTime(2026, 12, 2, 7);
      bloc = LiveShareBloc(gps, live, trips, clock: () => now);
    });
    tearDown(() => bloc.close());

    test('shares while the trip is active, throttled, and stops when the trip ends', () async {
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.starting);
      expect(bloc.state.tripId, _trip.id);
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.sharing);
      expect(live.published.single.$2.lat, 28.5);
      // same place 2 s later: not written
      now = now.add(const Duration(seconds: 2));
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      expect(live.published, hasLength(1));
      // 12 s later: written
      now = now.add(const Duration(seconds: 12));
      gps.fixes.add(_fix(28.5001, now));
      await _flush();
      expect(live.published, hasLength(2));
      expect(bloc.state.sent, 2);
      // the screen re-reporting the same trip does not restart anything
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.sharing);

      // the partner ends the trip: the trip stream says completed
      trips.day.add([_trip.copyWith(status: TripStatus.completed)]);
      await _flush();
      expect(bloc.state.status, LiveShareStatus.off);
      expect(live.stopped.single.id, _trip.id);
      // no more writes after the end
      now = now.add(const Duration(seconds: 30));
      gps.fixes.add(_fix(28.6, now));
      await _flush();
      expect(live.published, hasLength(2));
      expect(gps.fixes.hasListener, isFalse);
    });

    test('the screen showing the ended trip stops sharing too', () async {
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      bloc.add(LiveShareTrip(_trip.copyWith(status: TripStatus.completed)));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.off);
      expect(live.stopped, hasLength(1));
    });

    test('a scheduled trip shares nothing', () async {
      bloc.add(LiveShareTrip(_trip.copyWith(status: TripStatus.scheduled)));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.off);
      expect(gps.fixes.hasListener, isFalse);
    });

    test('permission: explain first, then ask; denied shows, granted starts', () async {
      gps.access = LocationAccess.denied;
      gps.onRequest = LocationAccess.denied;
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.needsPermission);
      expect(gps.requests, 0); // no system prompt before the explanation
      bloc.add(const LiveShareAllow());
      await _flush();
      expect(bloc.state.status, LiveShareStatus.denied);
      gps.onRequest = LocationAccess.granted;
      bloc.add(const LiveShareAllow());
      await _flush();
      expect(bloc.state.status, LiveShareStatus.starting);
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.sharing);
    });

    test('denied for good and GPS off open the right settings; nothing is written', () async {
      gps.access = LocationAccess.deniedForever;
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.deniedForever);
      bloc.add(const LiveShareOpenSettings());
      await _flush();
      expect(gps.opened, [LocationAccess.deniedForever]);
      bloc.add(const LiveShareStop());
      await _flush();
      expect(live.stopped, isEmpty); // this phone never shared
      gps.access = LocationAccess.serviceOff;
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      expect(bloc.state.status, LiveShareStatus.serviceOff);
      bloc.add(const LiveShareOpenSettings());
      await _flush();
      expect(gps.opened.last, LocationAccess.serviceOff);
    });

    test('sign-out / app closing stops sharing and switches the bus off', () async {
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      bloc.add(const LiveShareStop());
      await _flush();
      expect(bloc.state.status, LiveShareStatus.off);
      expect(live.stopped.single.id, _trip.id);
      expect(gps.fixes.hasListener, isFalse);
    });

    test('closing the bloc mid-trip switches the bus off', () async {
      bloc.add(LiveShareTrip(_trip));
      await _flush();
      gps.fixes.add(_fix(28.5, now));
      await _flush();
      await bloc.close();
      expect(live.stopped, hasLength(1));
    });
  });

  group('LiveShareCard', () {
    late _FakeLocation gps;
    setUp(() async {
      await setUpTestApp(signedInAs: 'crw_001');
      gps = _FakeLocation();
      getIt.unregister<LiveShareBloc>();
      getIt.registerLazySingleton<LiveShareBloc>(() => LiveShareBloc(gps, _RecordingLive(), _FakeTrips()));
    });

    Future<void> pumpCard(WidgetTester t, Trip trip) async {
      await t.pumpWidget(
        ScreenUtilInit(
          designSize: const Size(402, 874),
          builder: (_, _) => MaterialApp(home: Scaffold(body: LiveShareCard(trip: trip))),
        ),
      );
      await t.pump();
      await t.pump();
    }

    testWidgets('active trip: "Sharing live location" once a fix is sent', (t) async {
      await pumpCard(t, _trip);
      expect(find.text('Starting live location…'), findsOneWidget);
      gps.fixes.add(_fix(28.5, DateTime.now()));
      await t.pump();
      await t.pump();
      expect(find.text('Sharing live location'), findsOneWidget);
    });

    testWidgets('permission: explanation with Allow, then the denied state', (t) async {
      gps.access = LocationAccess.denied;
      gps.onRequest = LocationAccess.denied;
      await pumpCard(t, _trip);
      expect(find.text('Share the bus location with parents'), findsOneWidget);
      expect(find.textContaining('shared only during active trips'), findsOneWidget);
      await t.tap(find.text('Allow location'));
      await t.pump();
      await t.pump();
      expect(gps.requests, 1);
      expect(find.text('Location permission denied'), findsOneWidget);
      expect(find.text('Try again'), findsOneWidget);
    });

    testWidgets('a trip that is not active shows nothing', (t) async {
      await pumpCard(t, _trip.copyWith(status: TripStatus.scheduled));
      expect(find.byKey(const Key('live-share-card')), findsNothing);
    });
  });

  testWidgets('demo backend: the active trip screen shares and shows the indicator; ending the trip stops it', (t) async {
    final store = DemoStore();
    final today = isoDay(DateTime.now());
    store.ensureDay('bus_01', today);
    final id = Trip.idFor(today, 'bus_01', TripKind.drop);
    store.trips[id] = store.trips[id]!.copyWith(status: TripStatus.active, startedAt: DateTime.now());
    await setUpTestApp(signedInAs: 'crw_001', store: store);
    await pumpApp(t, location: RoutePaths.trip(id));
    expect(find.text('Sharing live location'), findsOneWidget);
    final live = getIt<ILiveLocationRepository>() as MockLiveLocationRepository;
    expect(live.docs['bus_01']!['active'], isTrue);
    expect(live.docs['bus_01']!['tripId'], id);
    expect(live.docs['bus_01']!['crewId'], 'crw_001');

    store.trips[id] = store.trips[id]!.copyWith(status: TripStatus.completed, endedAt: DateTime.now());
    store.notify();
    await t.pumpAndSettle();
    expect(find.text('Sharing live location'), findsNothing);
    expect(live.docs['bus_01']!['active'], isFalse);
    expect(live.docs['bus_01']!['lat'], isNotNull); // the last position stays
    expect(getIt<LiveShareBloc>().state.status, LiveShareStatus.off);
  });
}
