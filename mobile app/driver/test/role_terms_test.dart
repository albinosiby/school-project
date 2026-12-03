import 'package:driver_app/di/demo_data.dart';
import 'package:driver_app/di/injection.dart';
import 'package:driver_app/modules/crew/models/crew_models.dart';
import 'package:driver_app/modules/crew_attendance/models/crew_attendance_models.dart';
import 'package:driver_app/modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import 'package:driver_app/modules/leave/models/leave_models.dart';
import 'package:driver_app/utils/helpers/date_helper.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'helpers/pump_app.dart';

/// Per-role settings the server copies into `staff_self` (card version 3): timing, leave quota and salary.
void main() {
  group('RoleTerms.fromCard', () {
    test('reads timing, quota and salary of a version 3 card', () {
      final t = RoleTerms.fromCard({
        'version': 3,
        'timing': {'checkIn': '07:00', 'checkOut': '16:30'},
        'leaveQuota': {'Casual': 12, 'Sick': 8.0, 'bad': 'x'},
        'salary': {'monthlyPaise': 1700000, 'asOf': '2026-12-01', 'lastIncrement': {'amountPaise': -50050, 'effectiveFrom': '2026-12-01'}},
      });
      expect(t.checkIn, '07:00');
      expect(t.checkOut, '16:30');
      expect(t.leaveQuota, {'Casual': 12, 'Sick': 8});
      expect(t.salary, const Salary(monthlyPaise: 1700000, asOf: '2026-12-01', lastIncrement: SalaryIncrement(amountPaise: -50050, effectiveFrom: '2026-12-01')));
    });

    test('an older or empty card means no role setting', () {
      for (final card in [null, <String, dynamic>{'version': 2}, <String, dynamic>{'timing': {'checkIn': '', 'checkOut': ''}, 'leaveQuota': {}, 'salary': null}]) {
        expect(RoleTerms.fromCard(card), RoleTerms.none);
      }
      expect(RoleTerms.fromCard({'salary': {'monthlyPaise': 100000}}).salary!.lastIncrement, isNull);
    });

    test('effective check-in: the role time, else the school policy', () {
      expect(const RoleTerms(checkIn: '07:15').effectiveCheckIn('06:30'), '07:15');
      expect(RoleTerms.none.effectiveCheckIn('06:30'), '06:30');
      expect(checkInStatus('07:16', const RoleTerms(checkIn: '07:15').effectiveCheckIn('06:30')), 'Late');
      expect(checkInStatus('07:15', const RoleTerms(checkIn: '07:15').effectiveCheckIn('06:30')), 'Present');
      expect(checkInStatus('06:45', RoleTerms.none.effectiveCheckIn('06:30')), 'Late');
    });

    test('early out only before a set check-out time', () {
      const t = RoleTerms(checkOut: '16:00');
      expect(t.isEarlyOut('15:59'), isTrue);
      expect(t.isEarlyOut('16:00'), isFalse);
      expect(RoleTerms.none.isEarlyOut('09:00'), isFalse);
    });
  });

  test('CrewDay carries earlyOut only when true', () {
    const day = CrewDay(crewId: 'c', date: '2026-12-03', inTime: '06:20', outTime: '15:00', earlyOut: true);
    expect(day.toJson()['earlyOut'], isTrue);
    expect(CrewDay.fromJson(day.toJson()).earlyOut, isTrue);
    expect(const CrewDay(crewId: 'c', date: '2026-12-03').toJson().containsKey('earlyOut'), isFalse);
  });

  group('leave balance', () {
    CrewLeave leave(String type, String from, String to, String status) =>
        CrewLeave(id: '$type$from', crewId: 'c', type: type, from: from, to: to, reason: 'r', status: status);

    test('approved days this year per crew type with a quota', () {
      final leaves = [
        leave('Casual', '2026-03-02', '2026-03-04', 'Approved'), // 3
        leave('Casual', '2026-05-01', '2026-05-01', 'Pending'),
        leave('Casual', '2026-06-01', '2026-06-01', 'Rejected'),
        leave('Casual', '2025-12-31', '2026-01-01', 'Approved'), // last year
        leave('Sick', '2026-11-10', '2026-11-11', 'Approved'), // 2
        leave('Emergency', '2026-11-10', '2026-11-10', 'Approved'), // no quota
      ];
      final b = LeaveBalance.compute({'Sick': 8, 'Casual': 12, 'Annual': 20}, leaves, 2026);
      expect(b, const [LeaveBalance(type: 'Casual', quota: 12, used: 3), LeaveBalance(type: 'Sick', quota: 8, used: 2)]);
      expect(b.first.remaining, 9);
    });

    test('no quota, no balance', () {
      expect(LeaveBalance.compute(const {}, [leave('Casual', '2026-03-02', '2026-03-02', 'Approved')], 2026), isEmpty);
    });
  });

  group('salary formatting', () {
    test('rupees with Indian grouping, paise only when not whole', () {
      expect(rupees(1700000), '₹17,000');
      expect(rupees(1234567800), '₹1,23,45,678');
      expect(rupees(1700050), '₹17,000.50');
      expect(rupees(-200000), '−₹2,000');
      expect(signedRupees(200000), '+₹2,000');
      expect(signedRupees(-200000), '−₹2,000');
    });

    test('profile lines', () {
      expect(salaryLines(1700000), ('Monthly salary ₹17,000', null));
      expect(salaryLines(1700000, incrementPaise: 200000, effectiveFrom: '2026-12-01'), ('Monthly salary ₹17,000', 'Last increment +₹2,000 from 1 Dec 2026'));
      expect(salaryLines(1700000, incrementPaise: -150000, effectiveFrom: '2026-12-01').$2, 'Last increment −₹1,500 from 1 Dec 2026');
    });
  });

  group('demo app', () {
    testWidgets('profile shows the monthly salary and last increment', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/profile');
      final salary = find.text('Monthly salary ₹17,000');
      await tester.scrollUntilVisible(salary, 200, scrollable: find.byType(Scrollable).first);
      expect(salary, findsOneWidget);
      expect(find.text('Last increment +₹2,000 from 1 Dec 2026'), findsOneWidget);
    });

    testWidgets('no salary row when the role has no salary', (tester) async {
      final store = DemoStore();
      store.crew['crw_001'] = store.crew['crw_001']!.withTerms(RoleTerms.none);
      await setUpTestApp(signedInAs: 'crw_001', store: store);
      await pumpApp(tester, location: '/profile');
      expect(find.textContaining('Monthly salary'), findsNothing);
    });

    testWidgets('leave screen shows the balance per type with a quota', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/profile/leave');
      expect(find.textContaining('LEAVE BALANCE'), findsOneWidget);
      expect(find.textContaining('Casual · '), findsOneWidget);
      expect(find.textContaining('of 8 used'), findsOneWidget);
    });

    test('demo check-out before the role time is marked early', () async {
      await setUpTestApp(signedInAs: 'crw_001');
      final store = getIt<DemoStore>();
      store.crew['crw_001'] = store.crew['crw_001']!.withTerms(const RoleTerms(checkIn: '00:00', checkOut: '23:59'));
      final repo = getIt<ICrewAttendanceRepository>();
      await repo.punchIn();
      await repo.punchOut();
      final day = store.crewDays['${store.today}_crw_001']!;
      expect(day.status, day.inTime!.compareTo('00:00') > 0 ? 'Late' : 'Present');
      expect(day.earlyOut, day.outTime!.compareTo('23:59') < 0);
    });
  });
}
