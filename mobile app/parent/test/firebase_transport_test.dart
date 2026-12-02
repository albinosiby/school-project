import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/core/bloc/child_data_bloc.dart';
import 'package:parent_app/core/widgets/phone_call.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/modules/home/repositories/home_repository_interface.dart';
import 'package:parent_app/modules/student/repositories/firebase_student_repository.dart';
import 'package:parent_app/modules/transport/bloc/track_live_bloc.dart';
import 'package:parent_app/modules/transport/models/transport_models.dart';
import 'package:parent_app/modules/transport/repositories/firebase_transport_repository.dart';
import 'package:parent_app/modules/transport/repositories/transport_repository_interface.dart';
import 'package:parent_app/modules/transport/screens/widgets/trip_labels.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'package:parent_app/utils/services/local_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'helpers/pump_app.dart';

const sid = 'sch_1', uid = 'par_1', child = 'stu_101';

/// India wall-clock time on 2026-11-03 as an instant.
DateTime ist(int h, int m, {int day = 3}) => DateTime.utc(
  2026,
  11,
  day,
  h,
  m,
).subtract(const Duration(hours: 5, minutes: 30));
String isoUtc(DateTime d) => d.toUtc().toIso8601String();

/// `par_transport/{child}` as the function writes it (contract §14.9).
Map<String, dynamic> busDoc({
  String date = '2026-11-03',
  Map<String, dynamic>? pickup,
  Map<String, dynamic>? drop,
  String stopId = 'stp_02',
}) => {
  'studentId': child,
  'busId': 'bus_01',
  'bus': 'Bus 14',
  'regNo': 'DL-01-AB-4092',
  'routeName': 'Route 4B',
  'model': '42-seater AC',
  'stopId': stopId,
  'stop': 'Greater Kailash',
  'pickupTime': '06:58',
  'dropTime': '15:55',
  'stops': [
    {
      'id': 'stp_01',
      'name': 'Lajpat Nagar',
      'pickupTime': '06:45',
      'dropTime': '15:40',
    },
    {
      'id': 'stp_02',
      'name': 'Greater Kailash',
      'pickupTime': '06:58',
      'dropTime': '15:55',
    },
    {
      'id': 'stp_03',
      'name': 'Nehru Place',
      'pickupTime': '07:10',
      'dropTime': '16:05',
    },
  ],
  'driver': {'name': 'Mr. Rajesh Kumar', 'phone': '+91 98100 44092'},
  'attendant': {'name': 'Ms. Sunita Devi', 'phone': '+91 98100 27731'},
  'today': {
    'date': date,
    'pickup':
        pickup ??
        {
          'status': 'scheduled',
          'startedAt': null,
          'endedAt': null,
          'mark': null,
          'markAt': null,
        },
    'drop':
        drop ??
        {
          'status': 'scheduled',
          'startedAt': null,
          'endedAt': null,
          'mark': null,
          'markAt': null,
        },
  },
  'updatedAt': '2026-11-03T01:00:00.000Z',
};

/// Scrolls [f] to the middle of the list so it can be tapped.
Future<void> reveal(WidgetTester t, Finder f) async {
  if (f.evaluate().isEmpty) {
    await t.scrollUntilVisible(
      f,
      250,
      scrollable: find
          .byWidgetPredicate(
            (w) => w is Scrollable && w.axisDirection == AxisDirection.down,
          )
          .first,
    );
  }
  await Scrollable.ensureVisible(t.element(f.first), alignment: .4);
  await t.pumpAndSettle();
}

void main() {
  group('par_transport mapping (FirebaseTransportRepository.fromDoc)', () {
    test(
      'school trip ignores legacy stop timings and retains real start and boarding times',
      () {
        final d = busDoc(
          pickup: {
            'status': 'active',
            'startedAt': isoUtc(ist(6, 45)),
            'mark': 'boarded',
            'markAt': isoUtc(ist(6, 59)),
          },
        );
        final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(9, 5));
        expect(t.onBus, isTrue);
        expect(t.statusOnly, isTrue);
        expect(t.kind, TripKind.pickup);
        expect(t.stops.map((s) => s.id), ['stp_01', 'stp_02', 'stp_03']);
        expect(t.stops.where((s) => s.isChildDrop).single.id, 'stp_02');
        expect(t.departedAt, ist(6, 45).toLocal());
        expect(t.boardedAt, ist(6, 59).toLocal());
        expect(t.phase, TripPhase.inTransit);
        expect(t.nextStop, isNull);
        expect(t.dropEta, isNull);
        expect(t.minutesToDrop, isNull);
        expect(t.minutesToNext, isNull);
        expect(t.stops.any(t.isPassed), isFalse);
        expect(t.busNo, '14');
        expect(t.route, '4B');
        expect(
          t.driver,
          const BusContact(
            name: 'Mr. Rajesh Kumar',
            role: 'Driver',
            phone: '+91 98100 44092',
          ),
        );
        expect(
          t.attendant,
          const BusContact(
            name: 'Ms. Sunita Devi',
            role: 'Bus attendant',
            phone: '+91 98100 27731',
          ),
        );
        expect(t.headline, ('On board', null));
        expect(t.progressToDrop, 0);
        expect(t.busId, 'bus_01');
        expect(t.safety, '42-seater AC');
        expect(t.days.map((d) => (d.kind, d.status, d.mark)), [
          (TripKind.pickup, TripStatus.active, BusMark.boarded),
          (TripKind.drop, TripStatus.scheduled, null),
        ]);
        expect(t.days.first.startedAt, ist(6, 45).toLocal());
        expect(t.days.first.markAt, ist(6, 59).toLocal());
      },
    );

    test('name-only stops work without any timetable or inferred arrival', () {
      final d = busDoc(pickup: {'status': 'active'})
        ..remove('pickupTime')
        ..remove('dropTime')
        ..['stops'] = [
          {'id': 'stp_01', 'name': 'Lajpat Nagar'},
          {'id': 'stp_02', 'name': 'Greater Kailash'},
        ];
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(11, 50));
      expect(t.phase, TripPhase.inTransit);
      expect(t.departedAt, isNull);
      expect(t.elapsedMinutes, 0);
      expect(t.headline, ('On the way', null));
      expect(t.headlineDetail, 'Pickup at Greater Kailash');
      expect(t.childPill.$1, 'Not marked yet');
      expect(t.dropEta, isNull);
    });

    test('scheduled trip has no invented departure time or passed stops', () {
      final t = FirebaseTransportRepository.fromDoc(
        child,
        busDoc(),
        now: ist(6, 30),
      );
      expect(t.status, TripStatus.scheduled);
      expect(t.phase, TripPhase.scheduled);
      expect(t.elapsedMinutes, 0);
      expect(t.stops.every((s) => !t.isPassed(s)), isTrue);
      expect(t.nextStop, isNull);
      expect(t.departedAt, isNull);
      expect(t.headline, ('Not started', null));
      expect(t.days.first.statusPill.$1, 'Scheduled');
    });

    test('drop trip uses stop names without offsets or a scheduled ETA', () {
      final d = busDoc(pickup: {'status': 'completed'});
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(14, 0));
      expect(t.kind, TripKind.drop);
      expect(t.status, TripStatus.scheduled);
      expect(t.departedAt, isNull);
      expect(t.dropEta, isNull);
      expect(t.childStopCaps, "YOUR CHILD'S DROP");
    });

    test('only a recorded dropped mark changes the child arrival state', () {
      final d = busDoc(
        pickup: {
          'status': 'active',
          'mark': 'dropped',
          'markAt': isoUtc(ist(7, 20)),
        },
      );
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(7, 30));
      expect(t.phase, TripPhase.droppedOff);
      expect(t.headline, ('At school', null));
      expect(t.markAt, ist(7, 20).toLocal());
      expect(t.stops.any(t.isPassed), isFalse);
    });

    test(
      'once the morning trip is over the afternoon trip is next, even before noon',
      () {
        final d = busDoc(
          pickup: {'status': 'completed', 'startedAt': isoUtc(ist(6, 45))},
        );
        expect(
          FirebaseTransportRepository.fromDoc(child, d, now: ist(9, 0)).kind,
          TripKind.drop,
        );
      },
    );

    test('an active trip wins over the time of day', () {
      final d = busDoc(
        drop: {'status': 'active', 'startedAt': isoUtc(ist(11, 40))},
      );
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(11, 45));
      expect(t.kind, TripKind.drop);
      expect(t.status, TripStatus.active);
    });

    test('completed trip: past the last stop, child dropped', () {
      final d = busDoc(
        pickup: {'status': 'completed'},
        drop: {
          'status': 'completed',
          'startedAt': isoUtc(ist(15, 40)),
          'endedAt': isoUtc(ist(16, 10)),
          'mark': 'dropped',
          'markAt': isoUtc(ist(15, 56)),
        },
      );
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(17, 0));
      expect(t.status, TripStatus.completed);
      expect(t.elapsedMinutes, 30);
      expect(t.phase, TripPhase.completed);
      expect(t.stops.any(t.isPassed), isFalse);
      expect(t.nextStop, isNull);
      expect(t.mark, BusMark.dropped);
      expect(t.markAt, ist(15, 56).toLocal());
      expect(t.childPill.$1, 'Dropped off');
      expect(t.headline.$1, 'Dropped off');
      expect(t.days.first.statusPill.$1, 'Completed');
    });

    test('absent mark: not on the bus, no boarding time', () {
      final d = busDoc(
        pickup: {
          'status': 'active',
          'startedAt': isoUtc(ist(6, 45)),
          'mark': 'absent',
          'markAt': isoUtc(ist(6, 58)),
        },
      );
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(7, 2));
      expect(t.mark, BusMark.absent);
      expect(t.boardedAt, isNull);
      expect(t.childPill.$1, 'Not on the bus');
      expect(t.headline.$1, 'Marked absent');
      expect(t.childLine, contains('Marked absent'));
      expect(t.markVerb, 'Marked absent');
    });

    test(
      'yesterday\'s trip status is ignored: today\'s trip is still scheduled',
      () {
        final d = busDoc(
          date: '2026-11-02',
          pickup: {
            'status': 'active',
            'startedAt': isoUtc(ist(6, 45, day: 2)),
            'mark': 'boarded',
          },
        );
        final t = FirebaseTransportRepository.fromDoc(
          child,
          d,
          now: ist(6, 40),
        );
        expect(t.status, TripStatus.scheduled);
        expect(t.mark, isNull);
      },
    );

    test('missing crew, seat and child stop do not break the trip', () {
      final d = busDoc(stopId: 'stp_xx')
        ..remove('driver')
        ..['attendant'] = {'name': '', 'phone': ''}
        ..['stop'] = '';
      final t = FirebaseTransportRepository.fromDoc(child, d, now: ist(6, 30));
      expect(t.driver.name, 'Driver not assigned');
      expect(t.driver.phone, isEmpty);
      expect(t.attendant.name, 'Bus attendant not assigned');
      expect(t.stops.any((s) => s.isChildDrop), isFalse);
      expect(t.dropStop.id, 'stp_03'); // falls back to the last stop
    });

    test(
      'a bus without a stop list still shows the child\'s own stop; no stop at all is "not on a bus"',
      () {
        final one = FirebaseTransportRepository.fromDoc(
          child,
          busDoc()..['stops'] = <Object>[],
          now: ist(6, 30),
        );
        expect(one.stops.single.name, 'Greater Kailash');
        expect(one.stops.single.isChildDrop, isTrue);
        final none = FirebaseTransportRepository.fromDoc(
          child,
          busDoc()
            ..['stops'] = <Object>[]
            ..['stopId'] = ''
            ..['stop'] = '',
          now: ist(6, 30),
        );
        expect(none.onBus, isFalse);
      },
    );

    test('helpers: times, prefixes, statuses', () {
      expect(FirebaseTransportRepository.stripPrefix('Bus 14', 'bus'), '14');
      expect(FirebaseTransportRepository.stripPrefix('bus #9', 'bus'), '9');
      expect(
        FirebaseTransportRepository.stripPrefix('Route 4B', 'route'),
        '4B',
      );
      expect(FirebaseTransportRepository.statusOf('active'), TripStatus.active);
      expect(FirebaseTransportRepository.statusOf(null), isNull);
      expect(FirebaseTransportRepository.markOf('dropped'), BusMark.dropped);
      expect(telUri('+91 98100 44092'), 'tel:+919810044092');
      expect(telUri(''), isNull);
      expect(telUri('+'), isNull);
    });
  });

  group('FirebaseTransportRepository (Firestore)', () {
    late FakeFirebaseFirestore db;
    late ParentSession session;
    late LocalStorageService storage;
    late DateTime now;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      storage = LocalStorageService();
      await storage.init();
      db = FakeFirebaseFirestore();
      session = ParentSession(
        db: db,
        auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)),
      );
      await db.doc('users/$uid').set({
        'schoolId': sid,
        'role': 'parent',
        'studentIds': [child],
        'classIds': ['cls_10B'],
      });
      await session.load();
      now = ist(6, 50);
    });

    FirebaseTransportRepository repo() =>
        FirebaseTransportRepository(session, storage, clock: () => now);

    test('no par_transport doc: "not on a school bus", not an error', () async {
      final t = await repo().watchTrip(child).first;
      expect(t.onBus, isFalse);
      expect(t, BusTrip.notOnBus(child));
    });

    test(
      'reads the child\'s doc by id and follows changes (trip started by the crew)',
      () async {
        await db.doc('schools/$sid/par_transport/$child').set(busDoc());
        final seen = <BusTrip>[];
        final sub = repo().watchTrip(child).listen(seen.add);
        await pumpEventQueue();
        expect(seen.last.status, TripStatus.scheduled);
        await db.doc('schools/$sid/par_transport/$child').update({
          'today.pickup': {'status': 'active', 'startedAt': isoUtc(ist(6, 45))},
        });
        await pumpEventQueue();
        expect(seen.last.status, TripStatus.active);
        expect(seen.last.elapsedMinutes, 5);
        await db
            .doc('schools/$sid/par_transport/$child')
            .delete(); // taken off the bus
        await pumpEventQueue();
        expect(seen.last.onBus, isFalse);
        await sub.cancel();
      },
    );

    test(
      'watchLive: null before the crew share, then follows tr_live/{busId}',
      () async {
        final r = repo();
        final seen = <BusLocation?>[];
        final sub = r.watchLive('bus_01').listen(seen.add);
        await pumpEventQueue();
        expect(seen.last, isNull);
        final at = ist(6, 50);
        await db.doc('schools/$sid/tr_live/bus_01').set({
          'busId': 'bus_01',
          'bus': 'Bus 14',
          'tripId': '2026-11-03_bus_01_pickup',
          'kind': 'pickup',
          'active': true,
          'lat': 28.5677,
          'lng': 77,
          'heading': 90.5,
          'speed': 10,
          'accuracy': 6.5,
          'at': isoUtc(at),
          'atMs': at.millisecondsSinceEpoch,
          'crewId': 'crw_001',
        });
        await pumpEventQueue();
        final l = seen.last!;
        expect(l.busId, 'bus_01');
        expect(
          (l.lat, l.lng, l.heading, l.accuracy),
          (28.5677, 77.0, 90.5, 6.5),
        );
        expect(l.speedKmh, 36);
        expect(l.tripKind, TripKind.pickup);
        expect(l.at, at);
        expect(l.isLive(ist(6, 51)), isTrue);
        expect(l.isLive(ist(6, 53)), isFalse); // older than 2 minutes: stale
        expect(l.isStale(ist(6, 53)), isTrue);
        await db.doc('schools/$sid/tr_live/bus_01').update({'active': false});
        await pumpEventQueue();
        expect(seen.last!.active, isFalse);
        expect(seen.last!.isLive(ist(6, 50)), isFalse);
        expect(seen.last!.isStale(ist(6, 50)), isFalse);
        await sub.cancel();
        expect(await r.watchLive('').first, isNull);
      },
    );

    test('locationOf: missing or odd fields', () {
      expect(FirebaseTransportRepository.locationOf('b', null), isNull);
      final l = FirebaseTransportRepository.locationOf('b', {
        'active': true,
        'lat': '28.5',
        'at': '2026-11-03T01:00:00.000Z',
        'speed': -1,
      })!;
      expect(l.hasPosition, isFalse);
      expect(l.isLive(DateTime.utc(2026, 11, 3, 1)), isFalse);
      expect(l.at!.isAtSameMomentAs(DateTime.utc(2026, 11, 3, 1)), isTrue);
      expect(l.speedKmh, isNull);
      expect(l.tripKind, isNull);
    });

    test(
      'alert toggles are kept per child on the device and pushed through the stream',
      () async {
        await db.doc('schools/$sid/par_transport/$child').set(busDoc());
        final r = repo();
        final seen = <BusTrip>[];
        final sub = r.watchTrip(child).listen(seen.add);
        await pumpEventQueue();
        expect(seen.last.alertOn(BusAlert.delay), isFalse);
        await r.setAlert(child, BusAlert.delay, true);
        await r.setAlert(child, BusAlert.proximity, false);
        await pumpEventQueue();
        expect(seen.last.alertOn(BusAlert.delay), isTrue);
        expect(seen.last.alertOn(BusAlert.proximity), isFalse);
        await sub.cancel();
        // survives a restart, and other children keep the defaults
        final again = repo();
        expect(again.alertsOf(child)[BusAlert.delay], isTrue);
        expect(again.alertsOf('stu_102'), defaultBusAlerts);
        expect(await again.gateEntryOn(child, DateTime.now()), isNull);
      },
    );

    test('unreadable stored alerts fall back to the defaults', () async {
      await storage.setString('bus_alerts:$uid:$child', 'not json');
      expect(repo().alertsOf(child), defaultBusAlerts);
    });

    test(
      'TrackLiveBloc on Firestore: loading -> loaded, toggles alerts',
      () async {
        await db
            .doc('schools/$sid/par_transport/$child')
            .set(
              busDoc(
                pickup: {'status': 'active', 'startedAt': isoUtc(ist(6, 45))},
              ),
            );
        final bloc = TrackLiveBloc(repo());
        expect(bloc.state.status, LoadStatus.loading);
        bloc.add(const LoadChildData(child));
        final loaded = await bloc.stream.firstWhere(
          (s) => s.status == LoadStatus.loaded,
        );
        expect(loaded.data!.busNo, '14');
        bloc.add(const ToggleBusAlert(BusAlert.delay, true));
        await bloc.stream.firstWhere((s) => s.data!.alertOn(BusAlert.delay));
        expect(bloc.state.data!.minutesToDrop, isNull);
        expect(bloc.state.data!.phase, TripPhase.inTransit);
        await bloc.close();
      },
    );

    test(
      'BusLiveBloc follows the bus and keeps the last fix on an error',
      () async {
        final bloc = BusLiveBloc(repo());
        expect(bloc.state.loading, isTrue);
        bloc.add(const WatchBusLive('bus_01'));
        final none = await bloc.stream.firstWhere((s) => !s.loading);
        expect(none.location, isNull);
        expect(none.error, isNull);
        final at = ist(6, 50);
        final next = bloc.stream.firstWhere((s) => s.location != null);
        await db.doc('schools/$sid/tr_live/bus_01').set({
          'busId': 'bus_01',
          'active': true,
          'lat': 28.5,
          'lng': 77.2,
          'at': isoUtc(at),
          'atMs': at.millisecondsSinceEpoch,
        });
        final got = await next;
        expect(got.location!.lat, 28.5);
        expect(got.busId, 'bus_01');
        // switching bus restarts the stream
        bloc.add(const WatchBusLive('bus_02'));
        final other = await bloc.stream.firstWhere(
          (s) => s.busId == 'bus_02' && !s.loading,
        );
        expect(other.location, isNull);
        await bloc.close();
      },
    );

    test(
      'BusLiveBloc: an error without a fix shows, with a fix keeps it',
      () async {
        final fake = _FailingLive();
        final bloc = BusLiveBloc(fake)..add(const WatchBusLive('bus_01'));
        final err = await bloc.stream.firstWhere((s) => s.error != null);
        expect(err.location, isNull);
        fake.first = BusLocation(
          busId: 'bus_01',
          active: true,
          lat: 1,
          lng: 2,
          at: DateTime.now(),
        );
        bloc.add(const WatchBusLive('bus_01'));
        final kept = await bloc.stream.firstWhere(
          (s) => !s.loading && s.location != null,
        );
        await pumpEventQueue();
        expect(bloc.state.location, kept.location);
        expect(bloc.state.error, isNull);
        await bloc.close();
      },
    );

    test(
      'TrackLiveBloc: a child without a bus loads as the empty trip',
      () async {
        final bloc = TrackLiveBloc(repo())..add(const LoadChildData(child));
        final s = await bloc.stream.firstWhere(
          (s) => s.status != LoadStatus.loading,
        );
        expect(s.status, LoadStatus.loaded);
        expect(s.data!.onBus, isFalse);
        await bloc.close();
      },
    );
  });

  group('Student profile TransportInfo from par_transport', () {
    test('bus, route, stop, driver and attendant without stop timings', () {
      final t = FirebaseStudentRepository.transportOf(busDoc());
      expect(t.onBus, isTrue);
      expect(t.busNo, 'Bus #14');
      expect(t.route, 'Route 4B');
      expect(t.stopName, 'Greater Kailash');
      expect(t.stopAddress, isEmpty);
      expect(t.driver, 'Mr. Rajesh Kumar');
      expect(t.driverPhone, '+91 98100 44092');
      expect(t.attendant, 'Ms. Sunita Devi');
      expect(t.supervisorPhone, '+91 98100 27731');
      expect(t.statusOnly, isTrue);
    });

    test('no doc: not on a school bus', () {
      final t = FirebaseStudentRepository.transportOf(null);
      expect(t.onBus, isFalse);
    });

    test(
      'watchProfile fills transport from the projection and updates when it changes',
      () async {
        final db = FakeFirebaseFirestore();
        final session = ParentSession(
          db: db,
          auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)),
        );
        await db.doc('users/$uid').set({
          'schoolId': sid,
          'role': 'parent',
          'studentIds': [child],
          'classIds': ['cls_10B'],
        });
        await db.doc('schools/$sid/students/$child').set({
          'name': 'Aarav Sharma',
          'grade': '10',
          'section': 'B',
          'classId': 'cls_10B',
        });
        await session.load();
        final repo = FirebaseStudentRepository(session, FakeLauncher());
        final seen = <String>[];
        final sub = repo
            .watchProfile(child)
            .listen((p) => seen.add(p.transport.busNo));
        await pumpEventQueue();
        expect(seen.last, isEmpty);
        await db.doc('schools/$sid/par_transport/$child').set(busDoc());
        await pumpEventQueue();
        expect(seen.last, 'Bus #14');
        await sub.cancel();
      },
    );
  });

  group('Track Live and Home on the Firestore projection', () {
    late FakeFirebaseFirestore db;

    Future<void> useFirestoreTransport(
      WidgetTester t, {
      Map<String, dynamic>? doc,
    }) async {
      await t.runAsync(() async {
        db = FakeFirebaseFirestore();
        final session = ParentSession(
          db: db,
          auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)),
        );
        await db.doc('users/$uid').set({
          'schoolId': sid,
          'role': 'parent',
          'studentIds': [DemoData.aarav.id],
        });
        if (doc != null)
          await db
              .doc('schools/$sid/par_transport/${DemoData.aarav.id}')
              .set(doc);
        await session.load();
        getIt.unregister<ITransportRepository>();
        getIt.registerSingleton<ITransportRepository>(
          FirebaseTransportRepository(session, getIt<LocalStorageService>()),
        );
      });
    }

    String todayIst() => isoDay(
      DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 30)),
    );

    testWidgets('crew-update caption, crew calls open the dialer with tel:', (
      t,
    ) async {
      final launcher = await setUpTestApp(signedIn: true);
      await useFirestoreTransport(t, doc: busDoc(date: todayIst()));
      await pumpApp(t, location: RoutePaths.trackLive);
      await t.pump(const Duration(milliseconds: 50));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('track-status-caption')), findsOneWidget);
      expect(find.text(tripStatusCaption), findsOneWidget);
      expect(find.text('Bus #14'), findsOneWidget);
      // no tr_live doc yet: the map says when the location will appear
      expect(find.text('Not live'), findsOneWidget);
      expect(find.text(liveWaitingTitle), findsOneWidget);
      expect(find.text('No location shared yet'), findsOneWidget);
      expect(find.textContaining(' ETA'), findsNothing);
      expect(find.textContaining('06:58'), findsNothing);
      expect(find.textContaining('03:55'), findsNothing);
      expect(find.textContaining('km/h'), findsNothing);
      expect(find.text('Greater Kailash'), findsWidgets);
      expect(find.text('Morning pickup'), findsOneWidget);
      expect(find.text('Afternoon drop'), findsOneWidget);

      final callDriver = find.byTooltip('Call Mr. Rajesh Kumar');
      await reveal(t, callDriver);
      expect(find.text('Driver • +91 98100 44092'), findsOneWidget);
      expect(find.text('Helper • +91 98100 27731'), findsOneWidget);
      await t.tap(callDriver);
      await t.pumpAndSettle();
      expect(find.text('Driver • +91 98100 44092'), findsWidgets);
      await t.tap(find.text('Call now'));
      await t.pumpAndSettle();
      expect(launcher.opened, ['tel:+919810044092']);
      expect(find.textContaining('Calling Mr. Rajesh Kumar'), findsOneWidget);

      await t.tap(find.byTooltip('Call Ms. Sunita Devi'));
      await t.pumpAndSettle();
      await t.tap(find.text('Call now'));
      await t.pumpAndSettle();
      expect(launcher.opened.last, 'tel:+919810027731');
    });

    testWidgets(
      'a live tr_live fix shows the bus on the map; an old one is not live',
      (t) async {
        await setUpTestApp(signedIn: true);
        await useFirestoreTransport(
          t,
          doc: busDoc(
            date: todayIst(),
            pickup: {
              'status': 'active',
              'startedAt': DateTime.now().toUtc().toIso8601String(),
            },
          ),
        );
        Future<void> putLive(DateTime at, {bool active = true}) => t.runAsync(
          () => db.doc('schools/$sid/tr_live/bus_01').set({
            'busId': 'bus_01',
            'active': active,
            'lat': 28.5677,
            'lng': 77.2433,
            'speed': 5,
            'at': at.toUtc().toIso8601String(),
            'atMs': at.millisecondsSinceEpoch,
          }),
        );
        await putLive(DateTime.now());
        await pumpApp(t, location: RoutePaths.trackLive);
        await t.pump(const Duration(milliseconds: 50));
        await t.pumpAndSettle();
        expect(find.text('Live • Bus #14'), findsOneWidget);
        expect(find.byKey(const Key('live-map-waiting')), findsNothing);
        expect(
          find.textContaining('Last updated just now • 18 km/h'),
          findsOneWidget,
        );
        expect(find.byKey(const Key('live-map-recentre')), findsOneWidget);
        expect(find.text('On the way'), findsOneWidget);

        await putLive(DateTime.now().subtract(const Duration(minutes: 5)));
        await t.pump(const Duration(milliseconds: 50));
        await t.pumpAndSettle();
        expect(find.text('Not live'), findsOneWidget);
        expect(find.text(liveWaitingTitle), findsOneWidget);
        expect(
          find.textContaining('No signal from the bus since 5 min ago'),
          findsOneWidget,
        );
        expect(find.textContaining('Signal lost'), findsOneWidget);

        await putLive(DateTime.now(), active: false);
        await t.pump(const Duration(milliseconds: 50));
        await t.pumpAndSettle();
        expect(find.text(liveWaitingTitle), findsOneWidget);
        expect(find.textContaining('The last trip ended'), findsOneWidget);
      },
    );

    testWidgets('the dialer failing shows the number to call instead', (
      t,
    ) async {
      final launcher = await setUpTestApp(
        signedIn: true,
        launcherSucceeds: false,
      );
      await useFirestoreTransport(t, doc: busDoc(date: todayIst()));
      await pumpApp(t, location: RoutePaths.trackLive);
      await t.pump(const Duration(milliseconds: 50));
      await t.pumpAndSettle();
      final callDriver = find.byTooltip('Call Mr. Rajesh Kumar');
      await reveal(t, callDriver);
      await t.tap(callDriver);
      await t.pumpAndSettle();
      await t.tap(find.text('Call now'));
      await t.pumpAndSettle();
      expect(launcher.opened, hasLength(1));
      expect(
        find.text('Call Mr. Rajesh Kumar on +91 98100 44092'),
        findsOneWidget,
      );
    });

    testWidgets(
      'a child who is not on a school bus sees an empty state, and Home shows no bus card',
      (t) async {
        await setUpTestApp(signedIn: true);
        await useFirestoreTransport(t);
        await pumpApp(t, location: RoutePaths.trackLive);
        await t.pump(const Duration(milliseconds: 50));
        await t.pumpAndSettle();
        expect(find.text('Not on a school bus'), findsOneWidget);
        expect(find.textContaining('Ask the school office'), findsOneWidget);
        expect(find.text('Call now'), findsNothing);

        final home = await t.runAsync(
          () => getIt<IHomeRepository>().watchToday(DemoData.aarav.id).first,
        );
        expect(home!.bus, isNull);
      },
    );
  });
}

/// A live feed that fails until [first] is set.
class _FailingLive implements ITransportRepository {
  BusLocation? first;
  @override
  Stream<BusLocation?> watchLive(String busId) async* {
    final f = first;
    if (f != null) {
      yield f;
    }
    throw StateError('offline');
  }

  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}
