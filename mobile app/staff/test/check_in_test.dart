import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/modules/crew_attendance/repositories/firebase_crew_attendance_repository.dart';
import 'package:staff_app/modules/staff_attendance/models/staff_attendance_models.dart';
import 'package:staff_app/modules/staff_attendance/repositories/firebase_staff_attendance_repository.dart';
import 'package:staff_app/utils/exceptions/app_exception.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

void main() {
  test('Late only after checkInBy (minutes, not strings)', () {
    expect(checkInStatus('08:15', '08:15'), 'Present');
    expect(checkInStatus('08:16', '08:15'), 'Late');
    expect(checkInStatus('07:59', '08:15'), 'Present');
    expect(checkInStatus('9:05', '08:15'), 'Late'); // single-digit hour
    expect(checkInStatus('10:00', '9:30'), 'Late');
    expect(isLate('garbage', '08:15'), isFalse);
  });

  group('office check-in on staff_attendance/{date}_{staffId}', () {
    late FakeFirebaseFirestore db;
    late FirebaseStaffAttendanceRepository repo;

    setUp(() async {
      db = FakeFirebaseFirestore();
      pinClock(DateTime(2026, 12, 2, 8, 16, 30));
      repo = FirebaseStaffAttendanceRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
    });
    tearDown(() => Clock.now = DateTime.now);

    test('08:16 with the default 08:15 deadline (no policy doc) writes a Late day', () async {
      await repo.checkIn();
      final doc = await schoolCol(db, 'staff_attendance').doc('2026-12-02_stf_041').get();
      expect(doc.data(), {
        'id': '2026-12-02_stf_041',
        'staffId': 'stf_041',
        'date': '2026-12-02',
        'in': '08:16',
        'out': null,
        'status': 'Late',
        'note': '',
        'source': 'app',
        'teacherId': 'stf_041',
        'updatedAt': DateTime(2026, 12, 2, 8, 16, 30).toUtc().toIso8601String(),
        'updatedBy': 'uid_meera',
      });
    });

    test('the policy checkInBy wins: 08:16 is on time when the school starts at 08:30', () async {
      await schoolCol(db, 'set_leave_policy').doc('policy').set({'checkInBy': '08:30', 'types': []});
      await repo.checkIn();
      final doc = await schoolCol(db, 'staff_attendance').doc('2026-12-02_stf_041').get();
      expect(doc.data()!['status'], 'Present');
    });

    test('checking in twice is refused; check-out changes only out and the stamp', () async {
      await repo.checkIn();
      await expectLater(repo.checkIn(), throwsA(isA<AppException>()));
      pinClock(DateTime(2026, 12, 2, 16, 40));
      await repo.checkOut();
      final doc = await schoolCol(db, 'staff_attendance').doc('2026-12-02_stf_041').get();
      expect(doc.data()!['in'], '08:16');
      expect(doc.data()!['status'], 'Late');
      expect(doc.data()!['out'], '16:40');
      expect(doc.data()!['updatedAt'], DateTime(2026, 12, 2, 16, 40).toUtc().toIso8601String());
      expect(checkOutPatch(staffId: 'stf_041', uid: 'uid_meera', time: '16:40').keys, unorderedEquals(['out', 'teacherId', 'updatedAt', 'updatedBy']));
    });

    test('regularization create, edit while Pending, withdraw', () async {
      const draft = RegularizationDraft(date: '2026-12-01', type: 'Check-out', time: '17:30', reason: 'Forgot to punch out');
      await repo.saveRegularization(draft);
      final q = await schoolCol(db, 'staff_regularizations').get();
      expect(q.docs, hasLength(1));
      final id = q.docs.single.id;
      final at = DateTime(2026, 12, 2, 8, 16, 30).toUtc().toIso8601String();
      expect(q.docs.single.data(), {
        'id': id,
        'staffId': 'stf_041',
        'date': '2026-12-01',
        'type': 'Check-out',
        'time': '17:30',
        'reason': 'Forgot to punch out',
        'note': '',
        'status': 'Pending',
        'at': at,
        'teacherId': 'stf_041',
        'updatedAt': at,
        'updatedBy': 'uid_meera',
      });
      pinClock(DateTime(2026, 12, 2, 9));
      await repo.saveRegularization(const RegularizationDraft(date: '2026-12-01', type: 'Check-out', time: '17:45', reason: 'Forgot to punch out'), id: id);
      final edited = (await schoolCol(db, 'staff_regularizations').doc(id).get()).data()!;
      expect(edited['time'], '17:45');
      expect(edited['at'], at, reason: 'an edit keeps the original request time');
      await repo.withdrawRegularization(id);
      expect((await schoolCol(db, 'staff_regularizations').get()).docs, isEmpty);
    });

    test('a future day or a bad time is rejected before writing', () async {
      await expectLater(repo.saveRegularization(const RegularizationDraft(date: '2026-12-03', type: 'Check-in', time: '08:00', reason: 'x')), throwsA(isA<AppException>()));
      await expectLater(repo.saveRegularization(const RegularizationDraft(date: '2026-12-01', type: 'Check-in', time: '8 am', reason: 'x')), throwsA(isA<AppException>()));
      expect((await schoolCol(db, 'staff_regularizations').get()).docs, isEmpty);
    });
  });

  test('bus helper check-in on tr_crew_attendance uses tr_settings/policy (default 06:30)', () async {
    final db = FakeFirebaseFirestore();
    await schoolCol(db, 'tr_crew').doc('crw_002').set({'name': 'Sunita Devi', 'role': 'attendant', 'busId': 'bus_01'});
    pinClock(DateTime(2026, 12, 2, 6, 31));
    addTearDown(() => Clock.now = DateTime.now);
    final repo = FirebaseCrewAttendanceRepository(await fakeSession(db, uid: 'uid_sunita', userDoc: helperUserDoc));
    await repo.punchIn();
    final doc = (await schoolCol(db, 'tr_crew_attendance').doc('2026-12-02_crw_002').get()).data()!;
    expect({...doc}..remove('updatedAt'), {
      'crewId': 'crw_002',
      'name': 'Sunita Devi',
      'role': 'attendant',
      'busId': 'bus_01',
      'date': '2026-12-02',
      'in': '06:31',
      'out': null,
      'status': 'Late',
      'source': 'app',
      'note': '',
      'updatedBy': 'uid_sunita',
    });
  });

  testWidgets('office Home: Check in now shows Late at 08:16 and then Check out', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_meera');
    await pumpApp(tester);
    expect(find.text('Not checked in'), findsOneWidget);
    await tester.tap(find.byKey(const Key('check_in')));
    await tester.pumpAndSettle();
    expect(find.text('On duty'), findsOneWidget);
    expect(find.text('Late'), findsWidgets);
    expect(find.byKey(const Key('check_out')), findsOneWidget);
    final day = app.store.staffDays['2026-12-02_${DemoStore.officeStaffId}']!;
    expect(day['status'], 'Late');
    expect(day['in'], '08:16');
    expect(day['source'], 'app');
  });
}
