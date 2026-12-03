import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:teacher_app/modules/attendance/models/attendance_models.dart';
import 'package:teacher_app/modules/attendance/repositories/attendance_repository.dart';
import 'package:teacher_app/modules/home/models/home_models.dart';
import 'package:teacher_app/modules/home/screens/profile_screen.dart';
import 'package:teacher_app/utils/helpers/role_settings.dart';
import 'package:teacher_app/utils/services/firebase/store_adapters.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';

final _ctx = AdapterContext(schoolId: 's1', staffId: 'stf_025', authUid: 'uid1', clock: () => DateTime(2026, 12, 3, 9));

Remote _remote({Map<String, dynamic>? self, String? policyCheckIn, List<Map<String, dynamic>> attendance = const []}) => {
  if (self != null) 'staff_self': [{'id': 'stf_025', ...self}],
  if (policyCheckIn != null) 'set_leave_policy': [{'id': 'policy', 'checkInBy': policyCheckIn}],
  'staff_attendance': attendance,
};

void main() {
  group('role timing (staff_self.timing, card v3)', () {
    test('effective check-in: role time, else the policy, else the built-in default', () {
      expect(effectiveCheckInBy({'timing': {'checkIn': '09:00', 'checkOut': '17:00'}}, '08:15'), '09:00');
      expect(effectiveCheckInBy({'timing': {'checkIn': '', 'checkOut': ''}}, '08:15'), '08:15');
      expect(effectiveCheckInBy({'version': 2}, '08:15'), '08:15');
      expect(effectiveCheckInBy(null, '08:15'), '08:15');
      expect(effectiveCheckInBy({'timing': {'checkIn': 'soon'}}, '08:15'), '08:15');
      expect(myCheckInBy(_ctx, _remote(self: {'timing': {'checkIn': '09:00'}}, policyCheckIn: '08:30')), '09:00');
      expect(myCheckInBy(_ctx, _remote(self: {}, policyCheckIn: '08:30')), '08:30');
      expect(myCheckInBy(_ctx, _remote()), kCheckInBy);
    });

    test('Late uses the role check-in time; status stays Present/Late', () {
      const a = StaffAttendanceAdapter();
      final row = {'id': 'sl', 'date': '2026-12-03', 'in': '08:50', 'out': null, 'status': 'Present', 'note': ''};
      // policy 08:30 alone: late
      expect(a.write(_ctx, _remote(policyCheckIn: '08:30'), row).single.data['status'], 'Late');
      // the role allows until 09:00: on time
      final role = _remote(self: {'timing': {'checkIn': '09:00', 'checkOut': ''}}, policyCheckIn: '08:30');
      expect(a.write(_ctx, role, row).single.data['status'], 'Present');
      expect(a.write(_ctx, role, {...row, 'in': '09:01'}).single.data['status'], 'Late');
      // empty role time falls back to the policy
      expect(a.write(_ctx, _remote(self: {'timing': {'checkIn': ''}}, policyCheckIn: '08:30'), row).single.data['status'], 'Late');
      expect(a.queries(_ctx, const {}).map((q) => q.collection), contains('staff_self'));
    });

    test('earlyOut: only before a non-empty role check-out time', () {
      expect(isEarlyOut('16:59', '17:00'), isTrue);
      expect(isEarlyOut('17:00', '17:00'), isFalse);
      expect(isEarlyOut('17:30', '17:00'), isFalse);
      expect(isEarlyOut('12:00', ''), isFalse);
      expect(isEarlyOut(null, '17:00'), isFalse);
    });

    test('punch out writes earlyOut: true before the role check-out, omits it otherwise', () {
      const a = StaffAttendanceAdapter();
      final day = {'id': '2026-12-03_stf_025', 'staffId': 'stf_025', 'date': '2026-12-03', 'in': '08:40', 'out': null, 'status': 'Present'};
      final role = _remote(self: {'timing': {'checkIn': '09:00', 'checkOut': '16:30'}}, attendance: [day]);
      final row = a.build(_ctx, role).single;
      expect(row['earlyOut'], isFalse);
      final early = a.write(_ctx, role, {...row, 'out': '15:10'}).single.data;
      expect((early['out'], early['earlyOut']), ('15:10', true));
      expect(early.containsKey('status'), isFalse);
      expect(a.write(_ctx, role, {...row, 'out': '16:45'}).single.data.containsKey('earlyOut'), isFalse);
      // no role check-out time: never early (there is no fallback)
      final noRole = _remote(self: {'timing': {'checkIn': '09:00', 'checkOut': ''}}, attendance: [day]);
      expect(a.write(_ctx, noRole, {...row, 'out': '10:00'}).single.data.containsKey('earlyOut'), isFalse);
      // read back
      final done = a.build(_ctx, _remote(attendance: [{...day, 'out': '15:10', 'earlyOut': true}])).single;
      expect(StaffLog.fromJson(done).earlyOut, isTrue);
    });

    test('att_timing gives the effective check-in and the role check-out', () {
      const t = StaffTimingAdapter();
      expect(t.build(_ctx, _remote(self: {'timing': {'checkIn': '09:00', 'checkOut': '17:00'}}, policyCheckIn: '08:30')).single,
          {'id': 'timing', 'checkIn': '09:00', 'checkOut': '17:00'});
      expect(t.build(_ctx, _remote(policyCheckIn: '08:30')).single, {'id': 'timing', 'checkIn': '08:30', 'checkOut': ''});
      expect(defaultAdapters().map((a) => a.local), contains('att_timing'));
    });

    test('local repository flags an early check-out from att_timing', () async {
      final db = LocalDatabaseService.memory({
        'att_staff': [
          {'id': 'd1', 'date': '2026-12-03', 'in': '08:40', 'out': null, 'status': 'Present', 'note': ''},
          {'id': 'd2', 'date': '2026-12-02', 'in': '08:40', 'out': null, 'status': 'Present', 'note': ''},
        ],
        'att_timing': [
          {'id': 'timing', 'checkIn': '09:00', 'checkOut': '16:30'},
        ],
      });
      final repo = LocalAttendanceRepository(db);
      expect(await repo.getTiming(), const StaffTiming(checkIn: '09:00', checkOut: '16:30'));
      await repo.punchOut('d1', '15:00');
      await repo.punchOut('d2', '16:40');
      final logs = {for (final l in await repo.getStaffLogs()) l.id: l};
      expect(logs['d1']!.earlyOut, isTrue);
      expect(logs['d2']!.earlyOut, isFalse);
      expect(await LocalAttendanceRepository(LocalDatabaseService.memory({})).getTiming(), const StaffTiming(checkIn: kDefaultCheckInBy));
    });
  });

  group('leave quota override (staff_self.leaveQuota)', () {
    test('leaveTotalFor: the override when present, else the policy total', () {
      expect(leaveTotalFor({'leaveQuota': {'CL': 10}}, 'CL', 12), 10);
      expect(leaveTotalFor({'leaveQuota': {'CL': 0}}, 'CL', 12), 0);
      expect(leaveTotalFor({'leaveQuota': {'CL': 10}}, 'ML', 8), 8);
      expect(leaveTotalFor({'leaveQuota': {}}, 'CL', 12), 12);
      expect(leaveTotalFor({}, 'CL', 12), 12);
      expect(leaveTotalFor(null, 'CL', 12), 12);
    });

    test('att_quota and lm_balance use the person\'s quota', () {
      final remote = {
        'staff_self': [
          {'id': 'stf_025', 'leaveQuota': {'CL': 10, 'EL': 20}},
        ],
        'staff_leaves': [
          {'id': 'l1', 'staffId': 'stf_025', 'type': 'Casual Leave', 'days': 2, 'status': 'Approved'},
        ],
        'set_leave_policy': [
          {'id': 'policy', 'types': [
            {'id': 'CL', 'name': 'Casual (CL)', 'type': 'Casual Leave', 'total': 12},
            {'id': 'ML', 'name': 'Medical (ML)', 'type': 'Medical Leave', 'total': 8},
            {'id': 'EL', 'name': 'Earned (EL)', 'type': 'Earned Leave', 'total': 15},
          ]},
        ],
      };
      expect(const LeaveQuotaAdapter().build(_ctx, remote).map((r) => (r['id'], r['total'], r['used'])), [('CL', 10, 2), ('ML', 8, 0), ('EL', 20, 0)]);
      expect(const LeaveBalanceAdapter().build(_ctx, remote).map((r) => (r['id'], r['total'])), [('lb_CL', 10), ('lb_ML', 8), ('lb_EL', 20)]);
      expect(const LeaveBalanceAdapter().queries(_ctx, const {}).map((q) => q.collection), containsAll(['set_leave_policy', 'staff_self']));
    });
  });

  group('salary (staff_self.salary)', () {
    test('Indian grouping, no paise when whole, negative with a minus sign', () {
      expect(formatPaise(1700000), '₹17,000');
      expect(formatPaise(1700050), '₹17,000.50');
      expect(formatPaise(12345678900), '₹12,34,56,789');
      expect(formatPaise(99900), '₹999');
      expect(formatPaise(0), '₹0');
      expect(formatPaise(-50000), '−₹500');
      expect(indianGrouping(100000), '1,00,000');
      expect(formatDayMonthYear('2026-12-01'), '1 Dec 2026');
    });

    test('parsing: null / missing / malformed salary is none', () {
      expect(StaffSalary.fromCard({'salary': null}), isNull);
      expect(StaffSalary.fromCard({}), isNull);
      expect(StaffSalary.fromCard(null), isNull);
      expect(StaffSalary.fromCard({'salary': {'asOf': '2026-12-01'}}), isNull);
      final s = StaffSalary.fromCard({
        'salary': {'monthlyPaise': 1700000, 'asOf': '2026-12-01', 'lastIncrement': {'amountPaise': 200000, 'effectiveFrom': '2026-12-01'}},
      })!;
      expect(s.monthlyLabel, '₹17,000');
      expect(s.incrementLabel, '+₹2,000 from 1 Dec 2026');
      expect(StaffSalary.fromJson(s.toJson()), s);
      final cut = StaffSalary.fromJson({'monthlyPaise': 1500000, 'asOf': '2026-12-01', 'lastIncrement': {'amountPaise': -100000, 'effectiveFrom': '2026-11-01'}})!;
      expect(cut.incrementLabel, '−₹1,000 from 1 Nov 2026');
      expect(StaffSalary.fromJson({'monthlyPaise': 1500000, 'asOf': '2026-12-01', 'lastIncrement': null})!.incrementLabel, isNull);
    });

    test('hm_profile carries the salary; FacultyProfile parses it', () {
      final card = {'id': 'stf_025', 'salary': {'monthlyPaise': 1700000, 'asOf': '2026-12-01', 'lastIncrement': null}};
      final with_ = const ProfileAdapter().build(_ctx, {'staff_self': [card]}).single;
      expect(FacultyProfile.fromJson(with_).salary, const StaffSalary(monthlyPaise: 1700000, asOf: '2026-12-01'));
      final without = const ProfileAdapter().build(_ctx, {'staff_self': [{'id': 'stf_025'}]}).single;
      expect(without['salary'], isNull);
      expect(FacultyProfile.fromJson(without).salary, isNull);
    });

    testWidgets('SalaryRow shows the monthly salary and the last increment', (tester) async {
      Future<void> pump(StaffSalary s) => tester.pumpWidget(ScreenUtilInit(
        designSize: const Size(390, 844),
        builder: (_, _) => MaterialApp(home: Scaffold(body: SalaryRow(s))),
      ));
      await pump(const StaffSalary(monthlyPaise: 1700000, asOf: '2026-12-01', incrementPaise: 200000, incrementFrom: '2026-12-01'));
      expect(find.text('Monthly salary'), findsOneWidget);
      expect(find.text('₹17,000'), findsOneWidget);
      expect(find.text('Last increment'), findsOneWidget);
      expect(find.text('+₹2,000 from 1 Dec 2026'), findsOneWidget);
      await pump(const StaffSalary(monthlyPaise: 1700000));
      expect(find.text('Last increment'), findsNothing);
    });
  });
}
