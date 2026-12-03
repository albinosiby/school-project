import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/modules/crew_attendance/repositories/firebase_crew_attendance_repository.dart';
import 'package:staff_app/modules/crew_leave/models/leave_models.dart';
import 'package:staff_app/modules/crew_leave/repositories/firebase_leave_repository.dart';
import 'package:staff_app/modules/profile/models/profile_models.dart';
import 'package:staff_app/modules/profile/repositories/firebase_profile_repository.dart';
import 'package:staff_app/modules/staff_attendance/models/staff_attendance_models.dart';
import 'package:staff_app/modules/staff_attendance/repositories/firebase_staff_attendance_repository.dart';
import 'package:staff_app/modules/staff_leave/models/staff_leave_models.dart';
import 'package:staff_app/modules/staff_leave/repositories/firebase_staff_leave_repository.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

/// Per-role check-in / check-out time, leave quota and salary from the person's own `staff_self` card (version 3).
void main() {
  Map<String, dynamic> card({String checkIn = '', String checkOut = '', Map<String, int> quota = const {}, Object? salary}) =>
      {'version': 3, 'timing': {'checkIn': checkIn, 'checkOut': checkOut}, 'leaveQuota': quota, 'salary': salary};

  group('RoleSettings.fromCard', () {
    test('reads timing, quota and salary; a missing card or older card has no role setting', () {
      final r = RoleSettings.fromCard(card(checkIn: '09:00', checkOut: '17:30', quota: {'CL': 15}, salary: {
        'monthlyPaise': 1700000, 'asOf': '2026-12-02', 'lastIncrement': {'amountPaise': 200000, 'effectiveFrom': '2026-12-01'},
      }));
      expect([r.checkIn, r.checkOut, r.leaveQuota], ['09:00', '17:30', {'CL': 15}]);
      expect(r.salary, const Salary(monthlyPaise: 1700000, asOf: '2026-12-02', lastIncrementPaise: 200000, lastIncrementFrom: '2026-12-01'));
      expect(RoleSettings.fromCard(null), RoleSettings.none);
      expect(RoleSettings.fromCard({'version': 2, 'empId': 'E1'}), RoleSettings.none);
    });

    test('malformed values are dropped', () {
      final r = RoleSettings.fromCard({'timing': {'checkIn': 'soon', 'checkOut': 5}, 'leaveQuota': {'CL': 'x', 'ML': -1, 'DL': 3.0}, 'salary': {'monthlyPaise': '17000'}});
      expect(r, const RoleSettings(leaveQuota: {'DL': 3}));
    });

    test('effective check-in: role time, else the fallback policy', () {
      expect(const RoleSettings(checkIn: '09:00').checkInOr('08:15'), '09:00');
      expect(RoleSettings.none.checkInOr('08:15'), '08:15');
    });
  });

  group('salary formatting', () {
    test('Indian grouping, no paise when whole, signed increments', () {
      expect(rupees(1700000), '₹17,000');
      expect(rupees(99900), '₹999');
      expect(rupees(12345678950), '₹12,34,56,789.50');
      expect(rupees(1250), '₹12.50');
      expect(rupees(200000, sign: true), '+₹2,000');
      expect(rupees(-200000, sign: true), '−₹2,000');
      expect(rupees(0), '₹0');
    });

    test('profile lines', () {
      const s = Salary(monthlyPaise: 1700000, lastIncrementPaise: 200000, lastIncrementFrom: '2026-12-01');
      expect(s.monthly, '₹17,000');
      expect(s.lastIncrement, '+₹2,000 from 1 Dec 2026');
      expect(const Salary(monthlyPaise: 1500000, lastIncrementPaise: -50000, lastIncrementFrom: '2026-04-15').lastIncrement, '−₹500 from 15 Apr 2026');
      expect(const Salary(monthlyPaise: 1500000).lastIncrement, isNull);
      expect(Salary.fromJson(null), isNull);
      expect(Salary.fromJson({'monthlyPaise': 1500000, 'lastIncrement': null})?.lastIncrement, isNull);
    });
  });

  test('earlyOut only before the role check-out time', () {
    expect(isEarlyOut('16:59', '17:00'), isTrue);
    expect(isEarlyOut('17:00', '17:00'), isFalse);
    expect(isEarlyOut('16:00', ''), isFalse);
    expect(checkOutPatch(staffId: 's', uid: 'u', time: '16:00', checkOutBy: '17:00')['earlyOut'], isTrue);
    expect(checkOutPatch(staffId: 's', uid: 'u', time: '17:10', checkOutBy: '17:00').containsKey('earlyOut'), isFalse);
  });

  group('office staff (Firebase)', () {
    late FakeFirebaseFirestore db;
    const staffId = 'stf_041';
    setUp(() {
      db = FakeFirebaseFirestore();
      pinClock(DateTime(2026, 12, 2, 8, 16, 30));
    });
    tearDown(() => Clock.now = DateTime.now);

    test('the role check-in time wins over the policy: 08:16 is on time for a 08:30 role', () async {
      await schoolCol(db, 'set_leave_policy').doc('policy').set({'checkInBy': '08:15', 'types': []});
      await schoolCol(db, 'staff_self').doc(staffId).set(card(checkIn: '08:30', checkOut: '17:00'));
      final repo = FirebaseStaffAttendanceRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
      await repo.checkIn();
      expect((await schoolCol(db, 'staff_attendance').doc('2026-12-02_$staffId').get()).data()!['status'], 'Present');
      final m = await repo.watch('2026-12').first;
      expect([m.checkInBy, m.checkOutBy], ['08:30', '17:00']);
    });

    test('an empty role time falls back to the policy (Late at 08:16)', () async {
      await schoolCol(db, 'staff_self').doc(staffId).set(card(checkOut: '17:00'));
      final repo = FirebaseStaffAttendanceRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
      await repo.checkIn();
      expect((await schoolCol(db, 'staff_attendance').doc('2026-12-02_$staffId').get()).data()!['status'], 'Late');
      expect((await repo.watch('2026-12').first).checkInBy, '08:15');
    });

    test('check-out before the role check-out time writes earlyOut; after it, no earlyOut', () async {
      await schoolCol(db, 'staff_self').doc(staffId).set(card(checkOut: '17:00'));
      final repo = FirebaseStaffAttendanceRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
      await repo.checkIn();
      pinClock(DateTime(2026, 12, 2, 16, 40));
      await repo.checkOut();
      final day = (await schoolCol(db, 'staff_attendance').doc('2026-12-02_$staffId').get()).data()!;
      expect(day['earlyOut'], isTrue);
      expect(StaffDay.fromJson(day).earlyOut, isTrue);

      pinClock(DateTime(2026, 12, 3, 8));
      await repo.checkIn();
      pinClock(DateTime(2026, 12, 3, 17, 5));
      await repo.checkOut();
      expect((await schoolCol(db, 'staff_attendance').doc('2026-12-03_$staffId').get()).data()!.containsKey('earlyOut'), isFalse);
    });

    test('no card: check-out never writes earlyOut', () async {
      final repo = FirebaseStaffAttendanceRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
      await repo.checkIn();
      pinClock(DateTime(2026, 12, 2, 12));
      await repo.checkOut();
      expect((await schoolCol(db, 'staff_attendance').doc('2026-12-02_$staffId').get()).data()!.containsKey('earlyOut'), isFalse);
    });

    test('leave balance uses the role quota per type id, else the policy total', () async {
      await schoolCol(db, 'set_leave_policy').doc('policy').set({
        'types': [
          {'id': 'CL', 'name': 'Casual (CL)', 'type': 'Casual Leave', 'total': 12},
          {'id': 'ML', 'name': 'Medical (ML)', 'type': 'Medical Leave', 'total': 10},
        ],
      });
      await schoolCol(db, 'staff_self').doc(staffId).set(card(quota: {'CL': 20}));
      await schoolCol(db, 'staff_leaves').doc('a').set({'staffId': staffId, 'status': 'Approved', 'days': 2, 'type': 'Casual Leave', 'from': '2026-11-03', 'to': '2026-11-04', 'reason': 'r'});
      final repo = FirebaseStaffLeaveRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
      final o = await repo.watch().firstWhere((o) => o.policy.types.first.total == 20);
      expect([for (final b in o.balance) (b.type.id, b.type.total, b.left)], [('CL', 20, 18.0), ('ML', 10, 10.0)]);
    });

    test('profile carries the salary; salary null hides it', () async {
      await schoolCol(db, 'staff').doc(staffId).set({'name': 'Meera Nair'});
      await schoolCol(db, 'staff_self').doc(staffId).set(card(salary: {
        'monthlyPaise': 1700000, 'asOf': '2026-12-02', 'lastIncrement': {'amountPaise': 200000, 'effectiveFrom': '2026-12-01'},
      }));
      final session = await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc);
      final repo = FirebaseProfileRepository(session, buildStaffCard: () async {});
      final p = await repo.watch().firstWhere((p) => p.salary != null);
      expect([p.salary!.monthly, p.salary!.lastIncrement], ['₹17,000', '+₹2,000 from 1 Dec 2026']);
      await schoolCol(db, 'staff_self').doc(staffId).set(card(salary: null));
      expect((await repo.watch().firstWhere((p) => p.salary == null)).salary, isNull);
    });
  });

  group('bus helper (Firebase)', () {
    late FakeFirebaseFirestore db;
    setUp(() async {
      db = FakeFirebaseFirestore();
      await schoolCol(db, 'tr_crew').doc('crw_002').set({'name': 'Sunita Devi', 'role': 'attendant', 'busId': 'bus_01'});
      pinClock(DateTime(2026, 12, 2, 6, 31));
    });
    tearDown(() => Clock.now = DateTime.now);

    test('role check-in time wins over tr_settings; early check-out writes earlyOut', () async {
      await schoolCol(db, 'staff_self').doc('stf_088').set(card(checkIn: '06:45', checkOut: '15:30'));
      final repo = FirebaseCrewAttendanceRepository(await fakeSession(db, uid: 'uid_sunita', userDoc: helperUserDoc));
      await repo.punchIn();
      final ref = schoolCol(db, 'tr_crew_attendance').doc('2026-12-02_crw_002');
      expect((await ref.get()).data()!['status'], 'Present');
      expect((await ref.get()).data()!.containsKey('earlyOut'), isFalse);
      final a = await repo.watch('2026-12').first;
      expect([a.checkInBy, a.checkOutBy], ['06:45', '15:30']);
      pinClock(DateTime(2026, 12, 2, 14, 50));
      await repo.punchOut();
      expect((await ref.get()).data()!['earlyOut'], isTrue);
      expect((await repo.watch('2026-12').first).today!.earlyOut, isTrue);
    });

    test('without a staffId the transport policy applies and nothing is early', () async {
      final repo = FirebaseCrewAttendanceRepository(await fakeSession(db, uid: 'uid_sunita', userDoc: {...helperUserDoc}..remove('staffId')));
      await repo.punchIn();
      final ref = schoolCol(db, 'tr_crew_attendance').doc('2026-12-02_crw_002');
      expect((await ref.get()).data()!['status'], 'Late');
      pinClock(DateTime(2026, 12, 2, 9));
      await repo.punchOut();
      expect((await ref.get()).data()!.containsKey('earlyOut'), isFalse);
    });

    test('leave quota comes from the card', () async {
      await schoolCol(db, 'staff_self').doc('stf_088').set(card(quota: {'Casual': 8}));
      final repo = FirebaseLeaveRepository(await fakeSession(db, uid: 'uid_sunita', userDoc: helperUserDoc));
      expect(await repo.watchQuota().first, {'Casual': 8});
    });
  });

  test('crew leave balance: approved days of this calendar year per type with a quota', () {
    CrewLeave l(String type, String from, String to, String status) => CrewLeave(id: '$type$from', crewId: 'c', type: type, from: from, to: to, reason: 'r', status: status);
    final leaves = [
      l('Casual', '2026-03-02', '2026-03-04', 'Approved'), // 3
      l('Casual', '2026-12-10', '2026-12-10', 'Pending'),
      l('Casual', '2025-12-30', '2025-12-31', 'Approved'), // last year
      l('Sick', '2026-11-23', '2026-11-23', 'Approved'), // 1
      l('Emergency', '2026-05-01', '2026-05-01', 'Approved'), // no quota
    ];
    expect(crewLeaveBalance({'Sick': 6, 'Casual': 8}, leaves, year: 2026), const [
      CrewLeaveBalance(type: 'Casual', used: 3, quota: 8),
      CrewLeaveBalance(type: 'Sick', used: 1, quota: 6),
    ]);
    expect(crewLeaveBalance(const {}, leaves, year: 2026), isEmpty);
  });

  test('office leave policy withQuota overrides only listed type ids', () {
    final p = const LeavePolicy().withQuota({'ML': 4});
    expect([for (final t in p.types.take(2)) (t.id, t.total)], [('CL', 12), ('ML', 4)]);
  });

  group('demo backend', () {
    tearDown(() => Clock.now = DateTime.now);

    testWidgets('bus helper Leave shows the yearly balance per quota type', (tester) async {
      await setUpDemoApp(signedInUid: 'uid_sunita');
      await pumpApp(tester, location: '/leave');
      expect(find.text('LEAVE BALANCE 2026'), findsOneWidget);
      expect(find.descendant(of: find.byKey(const Key('quota_Casual')), matching: find.text('0/8 used', findRichText: true)), findsOneWidget);
      expect(find.descendant(of: find.byKey(const Key('quota_Sick')), matching: find.text('1/6 used', findRichText: true)), findsOneWidget);
    });

    testWidgets('office Profile shows the monthly salary and last increment', (tester) async {
      await setUpDemoApp(signedInUid: 'uid_meera');
      await pumpApp(tester, location: '/profile');
      expect(find.text('₹19,000'), findsOneWidget);
      expect(find.text('+₹2,000 from 1 Apr 2026'), findsOneWidget);
    });

    testWidgets('office check-out before the role time is Left early (demo)', (tester) async {
      final app = await setUpDemoApp(signedInUid: 'uid_meera');
      await pumpApp(tester);
      await tester.tap(find.byKey(const Key('check_in')));
      await tester.pumpAndSettle();
      pinClock(DateTime(2026, 12, 2, 15));
      await tester.tap(find.byKey(const Key('check_out')));
      await tester.pumpAndSettle();
      expect(app.store.staffDays['2026-12-02_${DemoStore.officeStaffId}']!['earlyOut'], isTrue);
      expect(find.text('Left early'), findsWidgets);
    });
  });
}
