import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/design_system/design_system.dart';
import 'package:staff_app/modules/bus_attendance/models/attendance_models.dart';
import 'package:staff_app/modules/bus_attendance/repositories/firebase_attendance_repository.dart';
import 'package:staff_app/modules/trips/models/trip_models.dart';
import 'package:staff_app/modules/trips/repositories/firebase_trip_repository.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

Future<void> tapText(WidgetTester tester, String text) async {
  await tester.tap(find.text(text).last);
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('bus helper: checklist, start pickup, mark Boarded, Undo, Absent, end trip', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_sunita', now: DateTime(2026, 12, 2, 6, 40));
    await pumpApp(tester, location: '/bus');
    expect(find.text('Bus 14'), findsWidgets);
    expect(find.text('Rajesh Kumar'), findsOneWidget);

    // call the driver
    await tester.tap(find.byKey(const Key('call_driver')));
    await tester.pumpAndSettle();
    expect(app.launcher.opened.last, 'tel:+919876543210');

    // open the pickup trip: the checklist comes first
    await tester.tap(find.text('Morning Pickup').first);
    await tester.pumpAndSettle();
    await tapText(tester, 'Complete pre-trip checklist (0/6)');
    for (final label in ['Brakes & steering', 'Lights & indicators', 'Tyres & mirrors', 'Fuel & fluids', 'First-aid & fire kit', 'Cabin clean & seat belts']) {
      await tester.tap(find.text(label));
      await tester.pump();
    }
    await tapText(tester, 'Save & mark passed');
    final tripId = Trip.idFor('2026-12-02', 'bus_01', TripKind.pickup);
    expect(app.store.trips[tripId]!.checklist.complete, isTrue);

    // start the trip (odometer is optional)
    await tapText(tester, 'Start pickup trip');
    await tapText(tester, 'Start trip');
    expect(app.store.trips[tripId]!.status, TripStatus.active);
    expect(app.store.trips[tripId]!.startedBy, 'crw_002');

    // find Aarav quickly with the search field, then mark him
    await tester.enterText(find.descendant(of: find.byType(AppSearchField), matching: find.byType(TextField)), 'Aarav');
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const ValueKey('mark-Boarded-Aarav Sharma')));
    await tester.pumpAndSettle();
    final boarded = app.store.attendance[tripId]!.of('stu_101')!;
    expect(boarded.status, MarkStatus.boarded);
    expect(boarded.by, 'crw_002');
    expect(boarded.byName, 'Sunita Devi');
    expect(boarded.stopId, 'stp_01');
    expect(app.store.trips[tripId]!.boarded, 1);

    // Undo clears the mark
    await tester.tap(find.byKey(const ValueKey('mark-Undo-Aarav Sharma')));
    await tester.pumpAndSettle();
    expect(app.store.attendance[tripId]!.of('stu_101'), isNull);
    expect(app.store.trips[tripId]!.boarded, 0);

    // Absent, then Boarded after all
    await tester.tap(find.byKey(const ValueKey('mark-Absent-Aarav Sharma')));
    await tester.pumpAndSettle();
    expect(app.store.attendance[tripId]!.of('stu_101')!.status, MarkStatus.absent);
    await tester.tap(find.byKey(const ValueKey('mark-Boarded-Aarav Sharma')));
    await tester.pumpAndSettle();

    // guardian Call
    await tester.tap(find.bySemanticsLabel('Call Mr. Rahul Sharma').first);
    await tester.pumpAndSettle();
    expect(app.launcher.opened.last, 'tel:+919810000001');

    // end the pickup: boarded pupils arrive at school (dropped)
    await tapText(tester, 'End trip');
    await tapText(tester, 'End trip');
    expect(app.store.trips[tripId]!.status, TripStatus.completed);
    expect(app.store.attendance[tripId]!.of('stu_101')!.status, MarkStatus.dropped);
  });

  testWidgets('office staff cannot open bus screens', (tester) async {
    await setUpDemoApp(signedInUid: 'uid_meera');
    await pumpApp(tester, location: '/bus/trips/2026-12-02_bus_01_pickup');
    expect(find.text('Good morning, Meera'), findsOneWidget);
  });

  group('Firestore marks (tr_attendance/{tripId}.marks.{studentId})', () {
    late FakeFirebaseFirestore db;
    late Trip trip;
    late FirebaseAttendanceRepository repo;
    final at = DateTime(2026, 12, 2, 6, 52, 10);

    setUp(() async {
      db = FakeFirebaseFirestore();
      pinClock(at);
      await schoolCol(db, 'tr_crew').doc('crw_002').set({'name': 'Sunita Devi', 'role': 'attendant', 'busId': 'bus_01'});
      await schoolCol(db, 'tr_buses').doc('bus_01').set({'number': '14', 'routeName': 'Route 4B', 'driverId': 'crw_001', 'driver': 'Rajesh Kumar', 'attendantId': 'crw_002', 'attendant': 'Sunita Devi'});
      for (final id in ['stu_101', 'stu_102']) {
        await schoolCol(db, 'students').doc(id).set({'name': id, 'busId': 'bus_01', 'busStopId': 'stp_01'});
      }
      final session = await fakeSession(db, uid: 'uid_sunita', userDoc: helperUserDoc);
      // today's two trips are created by the first crew member to open the app
      final trips = await FirebaseTripRepository(session).watchDay('bus_01', '2026-12-02').first;
      trip = trips.firstWhere((t) => t.kind == TripKind.pickup);
      repo = FirebaseAttendanceRepository(session);
    });
    tearDown(() => Clock.now = DateTime.now);

    test('Boarded writes the mark and the trip counts; Undo removes it', () async {
      expect(trip.id, '2026-12-02_bus_01_pickup');
      expect(trip.total, 2);
      await repo.mark(trip, 'stu_101', MarkStatus.boarded, stopId: 'stp_01');
      final att = (await schoolCol(db, 'tr_attendance').doc(trip.id).get()).data()!;
      expect(att['marks'], {
        'stu_101': {'status': 'boarded', 'at': at.toUtc().toIso8601String(), 'by': 'crw_002', 'byName': 'Sunita Devi', 'stopId': 'stp_01'},
      });
      expect([att['tripId'], att['busId'], att['date'], att['kind'], att['total'], att['boarded'], att['updatedBy']], [trip.id, 'bus_01', '2026-12-02', 'pickup', 2, 1, 'uid_sunita']);
      final t = (await schoolCol(db, 'tr_trips').doc(trip.id).get()).data()!;
      expect([t['boarded'], t['dropped'], t['absent']], [1, 0, 0]);

      await repo.mark(trip, 'stu_101', null);
      final after = (await schoolCol(db, 'tr_attendance').doc(trip.id).get()).data()!;
      expect(after['marks'], isEmpty);
      expect((await schoolCol(db, 'tr_trips').doc(trip.id).get()).data()!['boarded'], 0);
    });
  });
}
