import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/core/bloc/data_bloc.dart' show LoadStatus;
import 'package:staff_app/di/injection.dart';
import 'package:staff_app/modules/notifications/bloc/notifications_bloc.dart';
import 'package:staff_app/modules/notifications/repositories/firebase_notification_repository.dart';
import 'package:staff_app/utils/helpers/clock.dart';
import 'helpers/test_app.dart';

void main() {
  group('stf_notifications on Firestore', () {
    late FakeFirebaseFirestore db;
    late FirebaseNotificationRepository repo;
    final readAt = DateTime(2026, 12, 2, 9, 30);

    setUp(() async {
      db = FakeFirebaseFirestore();
      pinClock(readAt);
      final col = schoolCol(db, 'stf_notifications');
      await col.doc('n1').set({'uid': 'uid_meera', 'type': 'leave', 'title': 'Leave approved', 'body': 'Casual Leave', 'route': '/leave', 'read': false, 'at': '2026-12-01T10:00:00.000Z'});
      await col.doc('n2').set({'uid': 'uid_meera', 'type': 'notice', 'title': 'Staff meeting', 'body': '', 'route': '/notices/ntc_5', 'read': false, 'at': '2026-12-02T03:00:00.000Z'});
      await col.doc('n3').set({'uid': 'uid_other', 'type': 'general', 'title': 'Not mine', 'body': '', 'route': '/home', 'read': false, 'at': '2026-12-02T04:00:00.000Z'});
      repo = FirebaseNotificationRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc));
    });
    tearDown(() => Clock.now = DateTime.now);

    test('lists only my rows, newest first', () async {
      final rows = await repo.watch().first;
      expect([for (final r in rows) r.id], ['n2', 'n1']);
      expect(rows.first.route, '/notices/ntc_5');
    });

    test('marking read writes exactly {read, updatedAt, updatedBy}', () async {
      await repo.markRead('n1');
      expect((await schoolCol(db, 'stf_notifications').doc('n1').get()).data(), {
        'uid': 'uid_meera',
        'type': 'leave',
        'title': 'Leave approved',
        'body': 'Casual Leave',
        'route': '/leave',
        'read': true,
        'at': '2026-12-01T10:00:00.000Z',
        'updatedAt': readAt.toUtc().toIso8601String(),
        'updatedBy': 'uid_meera',
      });
      expect(readPatch(uid: 'uid_meera', at: 'x'), {'read': true, 'updatedAt': 'x', 'updatedBy': 'uid_meera'});
    });

    test('bloc: unread count drops at once and the stream confirms it', () async {
      final bloc = NotificationsBloc(repo)..add(const WatchNotifications());
      await bloc.stream.firstWhere((s) => s.status == LoadStatus.loaded);
      expect(bloc.state.unread, 2);
      bloc.add(const MarkNotificationRead('n2'));
      await bloc.stream.firstWhere((s) => s.unread == 1);
      await Future<void>.delayed(Duration.zero);
      expect((await schoolCol(db, 'stf_notifications').doc('n2').get()).data()!['read'], isTrue);
      await bloc.close();
    });
  });

  testWidgets('tapping an unread notification marks it read and opens its route', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_meera');
    await pumpApp(tester);
    expect(getIt<NotificationsBloc>().state.unread, 1);
    await tester.tap(find.byKey(const Key('header-bell')));
    await tester.pumpAndSettle();
    expect(find.text('1 unread'), findsOneWidget);
    await tester.tap(find.byKey(const Key('notification_ntf_2')));
    await tester.pumpAndSettle();
    expect(app.store.notifications['ntf_2']!['read'], isTrue);
    expect(app.store.notifications['ntf_2']!['updatedBy'], 'uid_meera');
    expect(getIt<NotificationsBloc>().state.unread, 0);
    // route /notices/ntc_5 opened the notice
    expect(find.text('Staff meeting on Friday at 3:30 PM'), findsOneWidget);
  });
}
