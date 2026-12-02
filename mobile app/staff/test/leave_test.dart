import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/modules/crew_leave/repositories/firebase_leave_repository.dart';
import 'package:staff_app/modules/staff_leave/models/staff_leave_models.dart';
import 'package:staff_app/modules/staff_leave/repositories/firebase_staff_leave_repository.dart';
import 'package:staff_app/utils/exceptions/app_exception.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

void main() {
  final applyAt = DateTime(2026, 12, 2, 10, 5, 7);
  final applyIso = applyAt.toUtc().toIso8601String();
  final leaveId = 'lr_${applyAt.microsecondsSinceEpoch.toRadixString(36)}';

  test('leave days skip Sundays (Fri 4 to Mon 7 Dec 2026 = 3)', () {
    expect(leaveDays('2026-12-04', '2026-12-07'), 3);
    expect(leaveDays('2026-12-06', '2026-12-06'), 0);
    expect(leaveDays('2026-12-07', '2026-12-04'), 0);
  });

  test('Apply validation: reason, Sundays only, quota, overlap', () {
    final o = LeaveOverview(
      policy: const LeavePolicy(types: [LeaveType(id: 'CL', name: 'Casual (CL)', type: 'Casual Leave', total: 2)]),
      leaves: [
        StaffLeave.fromJson({'staffId': 's', 'type': 'Casual Leave', 'from': '2026-11-02', 'to': '2026-11-02', 'days': 1, 'status': 'Approved', 'reason': 'r'}, id: 'a'),
        StaffLeave.fromJson({'staffId': 's', 'type': 'Casual Leave', 'from': '2026-12-10', 'to': '2026-12-10', 'days': 1, 'status': 'Pending', 'reason': 'r'}, id: 'b'),
      ],
    );
    expect(const LeaveDraft(type: 'Casual Leave', from: '2026-12-03', to: '2026-12-03', reason: 'short').validate(o), contains('reason'));
    expect(const LeaveDraft(type: 'Casual Leave', from: '2026-12-06', to: '2026-12-06', reason: 'Family function at home').validate(o)['to'], 'Selected dates only include Sundays');
    expect(const LeaveDraft(type: 'Casual Leave', from: '2026-12-03', to: '2026-12-04', reason: 'Family function at home').validate(o)['to'], 'Only 1 day(s) of Casual Leave available');
    expect(const LeaveDraft(type: 'Casual Leave', from: '2026-12-10', to: '2026-12-10', reason: 'Family function at home').validate(o)['from'], 'You already have leave on these dates');
    expect(const LeaveDraft(type: 'Casual Leave', from: '2026-12-03', to: '2026-12-03', reason: 'Family function at home').validate(o), isEmpty);
    expect(o.balance.single.used, 1);
    expect(o.balance.single.left, 1);
  });

  group('office leave on staff_leaves + approvals mirror', () {
    late FakeFirebaseFirestore db;
    late FirebaseStaffLeaveRepository repo;

    setUp(() async {
      db = FakeFirebaseFirestore();
      pinClock(applyAt);
      await schoolCol(db, 'staff').doc('stf_041').set({'name': 'Meera Nair', 'department': 'Administration', 'empId': 'GIS-E-1041'});
      repo = FirebaseStaffLeaveRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
    });
    tearDown(() => Clock.now = DateTime.now);

    test('apply writes the exact staff_leaves doc and the approvals/lv_{id} mirror', () async {
      final saved = await repo.apply(const LeaveDraft(type: 'Casual Leave', from: '2026-12-04', to: '2026-12-07', reason: '  Sister\'s wedding in Kochi ', note: 'Ravi covers the desk'));
      expect(saved.id, leaveId);
      final leave = await schoolCol(db, 'staff_leaves').doc(leaveId).get();
      expect(leave.data(), {
        'id': leaveId,
        'staffId': 'stf_041',
        'from': '2026-12-04',
        'to': '2026-12-07',
        'start': '2026-12-04',
        'end': '2026-12-07',
        'type': 'Casual Leave',
        'days': 3,
        'coverage': 'Full Day',
        'reason': 'Sister\'s wedding in Kochi',
        'handovers': <Object>[],
        'note': 'Ravi covers the desk',
        'status': 'Pending',
        'createdAt': applyIso,
        'teacherId': 'stf_041',
        'updatedAt': applyIso,
        'updatedBy': 'uid_meera',
      });
      final mirror = await schoolCol(db, 'approvals').doc('lv_$leaveId').get();
      expect(mirror.data(), {
        'id': 'lv_$leaveId',
        'requester': 'Meera Nair',
        'ref': 'LV-${leaveId.substring(leaveId.length - 6).toUpperCase()}',
        'kind': 'leave',
        'dept': 'Administration',
        'title': 'Casual Leave',
        'detail': '3 days · 2026-12-04 to 2026-12-07',
        'remark': 'Sister\'s wedding in Kochi',
        'submitted': applyIso.substring(0, 19),
        'urgency': 'Standard',
        'tone': 'neutral',
        'status': 'pending',
        'source': 'staff_leaves',
        'sourceId': leaveId,
        'updatedAt': applyIso,
        'updatedBy': 'uid_meera',
      });
    });

    test('a one-day request without a note: no note key, singular detail, "Leave" appended to a bare type', () async {
      await repo.apply(const LeaveDraft(type: 'Duty', from: '2026-12-03', to: '2026-12-03', reason: 'Board exam duty at the centre'));
      final leave = (await schoolCol(db, 'staff_leaves').doc(leaveId).get()).data()!;
      expect(leave.containsKey('note'), isFalse);
      final mirror = (await schoolCol(db, 'approvals').doc('lv_$leaveId').get()).data()!;
      expect(mirror['title'], 'Duty Leave');
      expect(mirror['detail'], '1 day · 2026-12-03');
    });

    test('withdraw keeps a Cancelled copy in lm_withdrawn and deletes the request', () async {
      await repo.apply(const LeaveDraft(type: 'Casual Leave', from: '2026-12-04', to: '2026-12-04', reason: 'Bank work for the loan'));
      final original = (await schoolCol(db, 'staff_leaves').doc(leaveId).get()).data()!;
      final withdrawAt = DateTime(2026, 12, 2, 11);
      pinClock(withdrawAt);
      await repo.withdraw(leaveId);
      expect((await schoolCol(db, 'staff_leaves').doc(leaveId).get()).exists, isFalse);
      final copy = (await schoolCol(db, 'lm_withdrawn').doc(leaveId).get()).data();
      expect(copy, {
        ...original,
        'status': 'Cancelled',
        'withdrawnAt': withdrawAt.toUtc().toIso8601String(),
        'teacherId': 'stf_041',
        'updatedAt': withdrawAt.toUtc().toIso8601String(),
        'updatedBy': 'uid_meera',
      });
      // the history still lists it, as Cancelled
      final o = await repo.watch().first;
      expect(o.leaves.single.status, 'Cancelled');
      expect(o.leaves.single.id, leaveId);
    });

    test('a decided request cannot be withdrawn', () async {
      await schoolCol(db, 'staff_leaves').doc('lr_old').set({'staffId': 'stf_041', 'status': 'Approved', 'from': '2026-11-02', 'to': '2026-11-02', 'reason': 'r', 'type': 'Casual Leave'});
      await expectLater(repo.withdraw('lr_old'), throwsA(isA<AppException>()));
      expect((await schoolCol(db, 'staff_leaves').doc('lr_old').get()).exists, isTrue);
    });

    test('balance: used = approved days of the policy type', () async {
      await schoolCol(db, 'set_leave_policy').doc('policy').set({
        'types': [
          {'id': 'CL', 'name': 'Casual (CL)', 'type': 'Casual Leave', 'total': 12},
          {'id': 'ML', 'name': 'Medical (ML)', 'type': 'Medical Leave', 'total': 10},
        ],
      });
      for (final (id, status, days) in [('a', 'Approved', 2), ('b', 'Rejected', 3), ('c', 'Pending', 1), ('d', 'Completed', 1)]) {
        await schoolCol(db, 'staff_leaves').doc(id).set({'staffId': 'stf_041', 'status': status, 'days': days, 'type': 'casual leave', 'from': '2026-11-0$days', 'to': '2026-11-0$days', 'reason': 'r'});
      }
      final o = await repo.watch().first;
      expect([for (final b in o.balance) (b.type.id, b.used, b.left)], [('CL', 3.0, 9.0), ('ML', 0.0, 10.0)]);
    });
  });

  test('bus helper leave goes to tr_crew_leaves', () async {
    final db = FakeFirebaseFirestore();
    await schoolCol(db, 'tr_crew').doc('crw_002').set({'name': 'Sunita Devi', 'role': 'attendant', 'busId': 'bus_01'});
    pinClock(applyAt);
    addTearDown(() => Clock.now = DateTime.now);
    final repo = FirebaseLeaveRepository(await fakeSession(db, uid: 'uid_sunita', userDoc: helperUserDoc));
    final l = await repo.apply(type: 'Sick', from: '2026-12-03', to: '2026-12-04', reason: 'Fever');
    final doc = (await schoolCol(db, 'tr_crew_leaves').doc(l.id).get()).data()!;
    expect(doc, {
      'id': 'lv_crw_002_${applyAt.millisecondsSinceEpoch}',
      'crewId': 'crw_002',
      'name': 'Sunita Devi',
      'role': 'attendant',
      'busId': 'bus_01',
      'type': 'Sick',
      'from': '2026-12-03',
      'to': '2026-12-04',
      'days': 2,
      'reason': 'Fever',
      'status': 'Pending',
      'appliedAt': applyIso,
      'updatedAt': applyIso,
      'updatedBy': 'uid_sunita',
    });
    await repo.withdraw(l.id);
    expect((await schoolCol(db, 'tr_crew_leaves').doc(l.id).get()).exists, isFalse);
  });

  testWidgets('office Leave tab: apply from the form, then withdraw the pending request', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_meera', now: applyAt);
    await pumpApp(tester, location: '/leave/apply');
    await tester.enterText(find.descendant(of: find.byKey(const Key('leave_reason')), matching: find.byType(TextFormField)), 'Parent-teacher meeting at my son\'s school');
    await tester.tap(find.byKey(const Key('leave_submit')));
    await tester.pumpAndSettle();
    final doc = app.store.staffLeaves[leaveId]!;
    expect(doc['status'], 'Pending');
    expect(doc['from'], '2026-12-02');
    expect(doc['type'], 'Casual Leave');
    expect(app.store.approvals['lv_$leaveId']!['kind'], 'leave');

    await pumpApp(tester, location: '/leave');
    final withdraw = find.byKey(Key('withdraw_$leaveId'));
    await tester.scrollUntilVisible(withdraw, 200, scrollable: find.byType(Scrollable).last);
    await tester.drag(find.byType(Scrollable).last, const Offset(0, -200));
    await tester.pumpAndSettle();
    await tester.tap(withdraw);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Withdraw').last);
    await tester.pumpAndSettle();
    expect(app.store.staffLeaves.containsKey(leaveId), isFalse);
    expect(app.store.withdrawnLeaves[leaveId]!['status'], 'Cancelled');
    expect(DemoStore.officeStaffId, app.store.withdrawnLeaves[leaveId]!['teacherId']);
  });
}
