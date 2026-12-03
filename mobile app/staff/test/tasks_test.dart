import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/config/routes/routes.dart';
import 'package:staff_app/modules/tasks/bloc/tasks_bloc.dart';
import 'package:staff_app/modules/tasks/repositories/firebase_task_repository.dart';
import 'package:staff_app/utils/exceptions/app_exception.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

Map<String, dynamic> taskDoc({String staffId = 'stf_041', String status = 'Open', String due = '2026-12-03', String? time, String title = 'Fix the tap'}) => {
  'title': title, 'details': 'Leaking tap in the staff room', 'location': 'Staff room', 'priority': 'High', 'dueDate': due, 'dueTime': ?time,
  'assigneeStaffId': staffId, 'assigneeName': 'Meera Nair', 'assigneeDesignation': 'Office Staff', 'status': status,
  'createdAt': '2026-12-01T04:00:00.000Z', 'createdBy': 'uid_admin', 'createdByName': 'Principal', 'updatedAt': '2026-12-01T04:00:00.000Z', 'updatedBy': 'uid_admin',
};

void main() {
  final at = DateTime(2026, 12, 2, 9, 30);
  final iso = at.toUtc().toIso8601String();
  tearDown(() => Clock.now = DateTime.now);

  group('status update maps', () {
    test('Start writes exactly {status, startedAt, updatedAt, updatedBy}', () {
      expect(startTaskPatch(uid: 'u1', at: 'T'), {'status': 'In progress', 'startedAt': 'T', 'updatedAt': 'T', 'updatedBy': 'u1'});
    });
    test('Mark done adds the trimmed note only when there is one', () {
      expect(doneTaskPatch(uid: 'u1', at: 'T'), {'status': 'Done', 'doneAt': 'T', 'updatedAt': 'T', 'updatedBy': 'u1'});
      expect(doneTaskPatch(uid: 'u1', at: 'T', note: '   '), {'status': 'Done', 'doneAt': 'T', 'updatedAt': 'T', 'updatedBy': 'u1'});
      expect(doneTaskPatch(uid: 'u1', at: 'T', note: ' Replaced washer '), {'status': 'Done', 'doneAt': 'T', 'doneNote': 'Replaced washer', 'updatedAt': 'T', 'updatedBy': 'u1'});
      expect((doneTaskPatch(uid: 'u1', at: 'T', note: 'x' * 600)['doneNote'] as String).length, kTaskNoteMax);
    });
  });

  group('ordering and overdue', () {
    final now = DateTime(2026, 12, 2, 12, 0);
    StaffTask t(String id, String status, String due, {String? time, String? doneAt}) =>
        StaffTask.fromJson({...taskDoc(status: status, due: due, time: time), 'doneAt': ?doneAt}, id: id);

    test('active first by due date and time, then finished newest first', () {
      final list = [
        t('done_old', 'Done', '2026-11-20', doneAt: '2026-11-20T10:00:00.000Z'),
        t('open_late', 'Open', '2026-12-05'),
        t('prog_today_pm', 'In progress', '2026-12-02', time: '15:00'),
        t('done_new', 'Done', '2026-11-30', doneAt: '2026-12-01T10:00:00.000Z'),
        t('open_today_am', 'Open', '2026-12-02', time: '09:00'),
        t('cancelled', 'Cancelled', '2026-12-01'),
      ]..sort(taskOrder);
      // the cancelled row has no cancelledAt: it is ordered by updatedAt (2026-12-01T04:00)
      expect([for (final x in list) x.id], ['open_today_am', 'prog_today_pm', 'open_late', 'done_new', 'cancelled', 'done_old']);
    });

    test('overdue: active and past the due time (end of day without a time)', () {
      expect(t('a', 'Open', '2026-12-02', time: '09:00').isOverdue(now), isTrue);
      expect(t('b', 'In progress', '2026-12-02').isOverdue(now), isFalse);
      expect(t('c', 'Open', '2026-12-01').isOverdue(now), isTrue);
      expect(t('d', 'Done', '2026-12-01').isOverdue(now), isFalse);
      expect(t('e', 'Cancelled', '2026-11-01').isOverdue(now), isFalse);
    });
  });

  group('stf_tasks on Firestore', () {
    late FakeFirebaseFirestore db;
    late FirebaseStaffTaskRepository repo;

    setUp(() async {
      db = FakeFirebaseFirestore();
      pinClock(at);
      final col = schoolCol(db, 'stf_tasks');
      await col.doc('tsk_1').set(taskDoc(due: '2026-12-04'));
      await col.doc('tsk_2').set(taskDoc(due: '2026-12-01', status: 'In progress'));
      await col.doc('tsk_3').set(taskDoc(status: 'Done'));
      await col.doc('tsk_other').set(taskDoc(staffId: 'stf_099'));
      repo = FirebaseStaffTaskRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
    });

    test('lists only my tasks, active first by due date', () async {
      final rows = await repo.watch().first;
      expect([for (final r in rows) r.id], ['tsk_2', 'tsk_1', 'tsk_3']);
    });

    test('Start changes only status, startedAt, updatedAt, updatedBy', () async {
      await repo.start('tsk_1');
      expect((await schoolCol(db, 'stf_tasks').doc('tsk_1').get()).data(), {
        ...taskDoc(due: '2026-12-04'),
        'status': 'In progress', 'startedAt': iso, 'updatedAt': iso, 'updatedBy': 'uid_meera',
      });
    });

    test('Mark done with a note, and without one', () async {
      await repo.complete('tsk_2', note: '  Done before lunch ');
      expect((await schoolCol(db, 'stf_tasks').doc('tsk_2').get()).data(), {
        ...taskDoc(due: '2026-12-01', status: 'In progress'),
        'status': 'Done', 'doneAt': iso, 'doneNote': 'Done before lunch', 'updatedAt': iso, 'updatedBy': 'uid_meera',
      });
      await repo.complete('tsk_1');
      final d = (await schoolCol(db, 'stf_tasks').doc('tsk_1').get()).data()!;
      expect(d['status'], 'Done');
      expect(d.containsKey('doneNote'), isFalse);
      expect(d.containsKey('startedAt'), isFalse);
    });

    test('refuses finished tasks and other people\'s tasks', () async {
      await expectLater(repo.start('tsk_3'), throwsA(isA<AppException>()));
      await expectLater(repo.complete('tsk_3'), throwsA(isA<AppException>()));
      await expectLater(repo.start('tsk_2'), throwsA(isA<AppException>()));
      await expectLater(repo.start('tsk_other'), throwsA(isA<AppException>()));
      expect((await schoolCol(db, 'stf_tasks').doc('tsk_other').get()).data()!['status'], 'Open');
    });

    test('bloc: Start then Mark done, the list follows the stream', () async {
      final list = TasksBloc(repo)..add(const LoadData());
      await list.stream.firstWhere((s) => s.hasData);
      final started = list.stream.firstWhere((s) => s.data!.firstWhere((t) => t.id == 'tsk_1').isInProgress);
      final action = TaskActionBloc(repo)..add(const StartTask('tsk_1'));
      await action.stream.firstWhere((s) => s.done != null);
      await started;
      action.add(const CompleteTask('tsk_1', note: 'ok'));
      await action.stream.firstWhere((s) => s.done == 'Task marked done');
      final d = (await schoolCol(db, 'stf_tasks').doc('tsk_1').get()).data()!;
      expect([d['status'], d['startedAt'], d['doneAt'], d['doneNote']], ['Done', iso, iso, 'ok']);
      action.add(const StartTask('tsk_1'));
      await action.stream.firstWhere((s) => s.error != null);
      await action.close();
      await list.close();
    });
  });

  test('push route /tasks/{id} is accepted', () {
    expect(RoutePaths.pushTarget('/tasks'), '/tasks');
    expect(RoutePaths.pushTarget('/tasks/tsk_1733_ab12'), '/tasks/tsk_1733_ab12');
    expect(RoutePaths.pushTarget('/tasks/a/b'), RoutePaths.notifications);
  });

  testWidgets('office: Start and Mark done from the task screen (demo backend)', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_meera');
    await pumpApp(tester, location: '/home');
    expect(find.byKey(const Key('home_tasks')), findsOneWidget);
    await tester.tap(find.byKey(const Key('home_tasks')));
    await tester.pumpAndSettle();
    expect(find.text('My tasks'), findsOneWidget);
    expect(find.text('Overdue'), findsWidgets); // tsk_demo_2 was due yesterday
    await tester.tap(find.text('Print Class 10 admit cards'));
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('task_start')));
    await tester.pumpAndSettle();
    expect(app.store.tasks['tsk_demo_1']!['status'], 'In progress');
    expect(app.store.tasks['tsk_demo_1']!['updatedBy'], 'uid_meera');
    await tester.tap(find.byKey(const Key('task_done')));
    await tester.pumpAndSettle();
    await tester.enterText(find.descendant(of: find.byKey(const Key('task_note')), matching: find.byType(TextFormField)), 'Signed by the principal');
    await tester.tap(find.byKey(const Key('task_done_submit')));
    await tester.pumpAndSettle();
    expect(app.store.tasks['tsk_demo_1']!['status'], 'Done');
    expect(app.store.tasks['tsk_demo_1']!['doneNote'], 'Signed by the principal');
  });

  testWidgets('helper: tasks from Profile', (tester) async {
    await setUpDemoApp(signedInUid: 'uid_sunita');
    await pumpApp(tester, location: '/profile');
    await tester.scrollUntilVisible(find.text('My tasks'), 200);
    await tester.tap(find.text('My tasks'));
    await tester.pumpAndSettle();
    expect(find.text('Check the first-aid kit on Bus 14'), findsOneWidget);
  });
}
