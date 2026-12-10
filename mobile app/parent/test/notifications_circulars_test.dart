import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/design_system/design_system.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/main.dart';
import 'package:parent_app/modules/family/bloc/family_bloc.dart';
import 'package:parent_app/modules/notices/models/notice_models.dart';
import 'package:parent_app/modules/notices/repositories/firebase_notice_repository.dart';
import 'package:parent_app/modules/notices/repositories/notice_repository_interface.dart';
import 'package:parent_app/modules/notices/screens/circular_detail_screen.dart';
import 'package:parent_app/modules/notices/screens/circulars_screen.dart';
import 'package:parent_app/modules/notices/screens/widgets/latest_circular_card.dart';
import 'package:parent_app/modules/notifications/bloc/notifications_bloc.dart';
import 'package:parent_app/modules/notifications/models/notification_models.dart';
import 'package:parent_app/modules/notifications/models/notification_targets.dart';
import 'package:parent_app/modules/notifications/repositories/firebase_notification_repository.dart';
import 'package:parent_app/modules/notifications/screens/widgets/notification_visuals.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'package:parent_app/utils/services/local_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'helpers/pump_app.dart';

AppNotification _n(String id, {String type = '', String? route, String? noticeId, bool read = false, String title = 't'}) =>
    AppNotification(id: id, type: type, title: title, time: DateTime(2026, 11, 30), actionRoute: route, noticeId: noticeId, read: read);

Notice _c(String id, {DateTime? date, bool read = true, bool ack = false, bool requiresAck = true, bool pinned = false,
        String office = '', String title = 'Notice', String body = ''}) =>
    Notice(id: id, title: title, body: body, date: date ?? DateTime(2026, 11, 30), from: 'Office', read: read,
        acknowledged: ack, requiresAck: requiresAck, pinned: pinned, office: office);

void main() {
  group('notification routes', () {
    test('every route the functions send to parents opens its screen', () {
      final cases = {
        '/academics?section=attendance': '/academics?section=attendance', // parent.js absence / attendance message
        '/academics/homework/hw_1': '/academics/homework/hw_1', // homework, homeworkSchedule.js
        '/academics?section=resources': '/academics?section=resources', // resource shared
        '/academics': '/academics', // results, examEvents.js
        '/more/leave': '/more/leave', // leave decided
        '/messages/thread/th_9': '/messages/thread/th_9', // message, chatMeetings.js
        '/more/live': '/more/live', // live class, classReminders.js
        '/more/ptm': '/more/ptm', // PTM booking changes
        '/fees': '/fees', // invoices, payments, reminders
        '/more/certificates': '/more/certificates',
        '/more/documents': '/more/documents', // classShare.js document requests
        '/home/track': '/home/track', // transport.js
        '/more/tests/t_1': '/more/tests/t_1', // onlineTests.js
        '/more/exams': '/more/exams', // examDayReminders.js: exam-day morning reminder
      };
      cases.forEach((route, location) => expect(mapNotificationRoute(route), location, reason: route));
      // the behaviour page was removed: its pushes open the notification itself
      expect(mapNotificationRoute('/home/behaviour'), isNull);
    });

    test('teacher-app style paths are translated; /notifications and unknown paths have no screen', () {
      expect(mapNotificationRoute('/homework/hw_2'), RoutePaths.homework('hw_2'));
      expect(mapNotificationRoute('/marks'), RoutePaths.academicsSection('marks'));
      expect(mapNotificationRoute('/attendance'), RoutePaths.academicsSection('attendance'));
      expect(mapNotificationRoute('/timetable'), RoutePaths.academicsSection('timetable'));
      expect(mapNotificationRoute('/messages/th_3'), '/messages/thread/th_3');
      expect(mapNotificationRoute('/messages/new'), RoutePaths.newMessage);
      expect(mapNotificationRoute('/circulars'), RoutePaths.circulars);
      expect(mapNotificationRoute('/circulars/n1'), RoutePaths.circular('n1'));
      expect(mapNotificationRoute('/live-classes'), RoutePaths.liveClasses);
      expect(mapNotificationRoute('/meetings'), RoutePaths.ptm);
      expect(mapNotificationRoute('/leave-management/students'), RoutePaths.leave);
      expect(mapNotificationRoute('/academics?section=bogus'), RoutePaths.academics);
      expect(mapNotificationRoute(''), isNull);
      expect(mapNotificationRoute('/notifications'), isNull);
      expect(mapNotificationRoute('/exam-duties'), isNull);
      expect(mapNotificationRoute('/lesson-plans/lp_1'), isNull);
    });

    test('target: a notice opens its circular, a row without a screen opens its detail', () {
      expect(notificationTarget(_n('a', type: 'notice', route: '/notifications', noticeId: 'n1')), '/notices/n1');
      expect(notificationTarget(_n('b', type: 'ptm', route: '/notifications')), '/notifications/b');
      expect(notificationTarget(_n('c', type: 'event')), '/notifications/c');
      expect(notificationTarget(_n('d', type: 'fees', route: '/fees')), '/fees');
      expect(notificationTarget(_n('e', type: 'exam', route: '/exam-duties')), '/notifications/e');
    });
  });

  group('notification types', () {
    const types = [
      'attendance', 'homework', 'resource', 'results', 'leave', 'message', 'live', 'ptm', 'fees', 'certificate',
      'behaviour', 'documents', 'transport', 'test', 'meeting', 'exam', 'event', 'notice', 'lesson', 'assignment',
    ];

    test('every type the functions send has its own icon, tone, label and category', () {
      final generic = notificationVisual('something-new');
      for (final t in types) {
        expect(notificationVisual(t).icon, isNot(generic.icon), reason: t);
        expect(notificationKind(t).label, isNot('School Update'), reason: t);
      }
      expect(notificationKind('attendance', title: 'Absence alert').label, 'Absence Alert');
      expect(notificationVisual('attendance', title: 'Absence alert').tone, Tone.danger);
      expect(notificationVisual('attendance', title: 'Late arrival').tone, Tone.warning);
      expect(notificationKind('notice', title: 'Urgent: Fog').label, 'Urgent Circular');
      expect(notificationKind('fees', title: 'Payment received').label, 'Payment');
    });

    test('categories behind the filter chips', () {
      expect(notificationKind('homework').category, NotificationCategory.academic);
      expect(notificationKind('test').category, NotificationCategory.academic);
      expect(notificationKind('attendance').category, NotificationCategory.attendance);
      expect(notificationKind('leave').category, NotificationCategory.attendance);
      expect(notificationKind('fees').category, NotificationCategory.fees);
      expect(notificationKind('message').category, NotificationCategory.messages);
      expect(notificationKind('meeting').category, NotificationCategory.messages);
      expect(notificationKind('transport').category, NotificationCategory.transport);
      expect(notificationKind('notice').category, NotificationCategory.school);
      expect(notificationKind('ptm').category, NotificationCategory.school);
    });

    test('filters: All, New (unread) and each category; counts on the state', () {
      final items = [
        _n('1', type: 'homework'),
        _n('2', type: 'fees', read: true),
        _n('3', type: 'transport'),
        _n('4', type: 'message', read: true),
        _n('5', type: 'notice', noticeId: 'n1'),
      ];
      final s = NotificationsState(items: items);
      expect(s.countFor(NotificationFilter.all), 5);
      expect(s.countFor(NotificationFilter.unread), 3);
      expect(s.unread, 3);
      expect(s.countFor(NotificationFilter.academic), 1);
      expect(s.countFor(NotificationFilter.fees), 1);
      expect(s.countFor(NotificationFilter.transport), 1);
      expect(s.countFor(NotificationFilter.messages), 1);
      expect(s.countFor(NotificationFilter.school), 1);
      expect(s.countFor(NotificationFilter.attendance), 0);
      expect(s.copyWith(filter: NotificationFilter.unread).visible.map((n) => n.id), ['1', '3', '5']);
      expect(NotificationFilter.unread.label, 'New');
    });

    test('day groups and the time label', () {
      final now = DateTime(2026, 11, 30, 12);
      expect(notificationGroup(DateTime(2026, 11, 30, 8), now: now), 'Today');
      expect(notificationGroup(DateTime(2026, 11, 29, 8), now: now), 'Yesterday');
      expect(notificationGroup(DateTime(2026, 11, 26), now: now), 'Earlier this week');
      expect(notificationGroup(DateTime(2026, 11, 1), now: now), 'Older');
      expect(notificationAgo(DateTime(2026, 11, 30, 11, 50), now: now), '10m ago');
      expect(notificationAgo(DateTime(2026, 11, 30, 9, 59), now: now), '2h ago');
    });
  });

  group('circulars', () {
    final now = DateTime(2026, 11, 30, 10);
    final all = [
      _c('a', date: DateTime(2026, 11, 30), read: false, title: 'PTM schedule', office: 'Academic'),
      _c('b', date: DateTime(2026, 11, 27), ack: true, title: 'Winter timings', office: 'Holidays'),
      _c('c', date: DateTime(2026, 11, 2), title: 'Sports meet', office: 'Events', body: 'Fitness certificates'),
      _c('d', date: DateTime(2026, 10, 2), pinned: true, title: 'Fee policy', office: 'Fees'),
      _c('e', date: DateTime(2026, 11, 29), requiresAck: false, title: 'Selected classes'),
    ];

    test('views, search (title, message, sender, ref) and groups', () {
      expect(filterCirculars(all, view: CircularView.unread).map((c) => c.id), ['a']);
      expect(filterCirculars(all, view: CircularView.toAcknowledge).map((c) => c.id), ['a', 'c', 'd']);
      expect(filterCirculars(all, query: 'fitness').map((c) => c.id), ['c']);
      expect(filterCirculars(all, query: all[1].ref.toLowerCase()).map((c) => c.id), ['b']);
      expect(filterCirculars(all, group: 'Admin').map((c) => c.id), ['b', 'd']);
      expect(filterCirculars(all, group: 'Events').map((c) => c.id), ['c']);
      final g = groupCirculars(all, now: now);
      expect(g.pinned.map((c) => c.id), ['d']);
      expect(g.thisWeek.map((c) => c.id), ['a', 'e', 'b']);
      expect(g.earlier.map((c) => c.id), ['c']);
    });

    test('ref and labels as the admin web shows them', () {
      expect(_c('ntc_a1b2c3', date: DateTime(2026, 11, 22)).ref, 'CIR-2026-B2C3');
      expect(_c('x', office: 'Events').groupLabel, 'Events & Sports');
      expect(_c('x', office: 'Holiday').groupLabel, 'School Office');
    });

    test('Home picks the newest unread / to-acknowledge circular, pinned first', () {
      expect(LatestCircularCard.pick(const []), isNull);
      expect(LatestCircularCard.pick(all)?.id, 'd'); // pinned and to acknowledge
      expect(LatestCircularCard.pick([all[1], all[4]])?.id, 'e'); // nothing pending: the newest
      expect(LatestCircularCard.pick([all[0], all[1]])?.id, 'a');
    });
  });

  group('Firestore: read receipts and acknowledgements', () {
    late FakeFirebaseFirestore db;
    late ParentSession session;
    late LocalStorageService storage;
    const sid = 'sch_1', uid = 'par_1', child = 'stu_101';
    Future<void> put(String col, String id, Map<String, dynamic> data) => db.doc('schools/$sid/$col/$id').set(data);
    Future<Map<String, dynamic>> get(String col, String id) async =>
        (await db.doc('schools/$sid/$col/$id').get()).data() ?? {};

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      storage = LocalStorageService();
      await storage.init();
      db = FakeFirebaseFirestore();
      final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid));
      session = ParentSession(db: db, auth: auth);
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'parent', 'studentIds': [child], 'classIds': ['cls_10B']});
      await put('students', child, {'name': 'Aarav', 'grade': '10', 'section': 'B', 'classId': 'cls_10B', 'guardianUids': [uid]});
      await session.load();
      // a parent-visible notice and its feed row (appMessaging.js: app_{hash} with noticeId)
      await put('com_notices', 'n1', {
        'title': 'PTM on Saturday', 'body': 'Please come.', 'category': 'Academic', 'audience': 'All Parents',
        'parentVisible': true, 'status': 'Published', 'sentAt': '2026-11-28T04:00:00Z', 'author': 'Principal',
        'attachment': 'slots.pdf', 'attachmentSize': '80 KB', 'pinned': true,
      });
      await put('par_notifications', 'app_h1', {
        'uid': uid, 'studentId': '', 'type': 'notice', 'title': 'PTM on Saturday', 'body': 'Please come.',
        'route': '/notifications', 'read': false, 'at': '2026-11-28T04:00:01Z', 'noticeId': 'n1',
      });
      // a targeted notice: parents only get the feed row
      await put('par_notifications', 'app_h2', {
        'uid': uid, 'studentId': '', 'type': 'notice', 'title': 'Urgent: Bus 4 late', 'body': 'Road work.',
        'route': '/notifications', 'read': false, 'at': '2026-11-29T04:00:00Z', 'noticeId': 'n2',
      });
      await put('par_notifications', 'fee_1', {
        'uid': uid, 'type': 'fees', 'title': 'Fee reminder', 'body': '', 'route': '/fees', 'read': false,
        'at': '2026-11-27T04:00:00Z',
      });
    });

    test('notification rows: type, route and the notice id from the row', () async {
      final repo = FirebaseNotificationRepository(session, FirebaseNoticeRepository(session), storage);
      final list = await repo.watchNotifications().first;
      expect(list.map((n) => n.id), ['app_h2', 'app_h1', 'fee_1']);
      expect(list[1].noticeId, 'n1');
      expect(list[1].tag, 'Circular');
      expect(list[0].tag, 'Urgent Circular');
      expect(notificationTarget(list[1]), '/notices/n1');
      expect(notificationTarget(list[2]), '/fees');
      expect(list[2].category, NotificationCategory.fees);
    });

    test('circulars: unread from the feed row, targeted notices from their row, pinned and attachment', () async {
      final list = await FirebaseNoticeRepository(session).watchNotices(child).first;
      expect(list.map((c) => c.id), ['n2', 'n1']);
      final n1 = list[1], n2 = list[0];
      expect(n1.read, isFalse);
      expect(n1.needsAction, isTrue);
      expect(n1.pinned, isTrue);
      expect(n1.attachment, 'slots.pdf');
      expect(n1.group, 'Academic');
      expect(n2.deliveredOnly, isTrue);
      expect(n2.urgent, isTrue);
      expect(n2.title, 'Bus 4 late');
      expect(n2.needsAction, isFalse); // parents cannot acknowledge a notice they cannot read
    });

    test('opening marks the feed row read (the read receipt), acknowledging writes acks/{uid}', () async {
      final repo = FirebaseNoticeRepository(session);
      final seen = <List<Notice>>[];
      final sub = repo.watchNotices(child).listen(seen.add);
      await pumpEventQueue();
      await repo.markOpened('n1');
      expect((await get('par_notifications', 'app_h1'))['read'], isTrue);
      expect((await get('par_notifications', 'app_h2'))['read'], isFalse);
      await repo.acknowledge('n1');
      expect((await db.doc('schools/$sid/com_notices/n1/acks/$uid').get()).exists, isTrue);
      await pumpEventQueue();
      final n1 = seen.last.firstWhere((c) => c.id == 'n1');
      expect(n1.read && n1.acknowledged, isTrue);
      expect(n1.ackAt, isNotNull);
      await sub.cancel();
    });

    test('reading the notification counts as reading the circular', () async {
      final notices = FirebaseNoticeRepository(session);
      final repo = FirebaseNotificationRepository(session, notices, storage);
      await repo.markRead('app_h1');
      final list = await notices.watchNotices(child).first;
      expect(list.firstWhere((c) => c.id == 'n1').read, isTrue);
    });
  });

  group('screens', () {
    Future<void> open(WidgetTester t, String location) async {
      await setUpTestApp(signedIn: true);
      getIt<FamilyBloc>().add(const LoadFamily());
      await pumpApp(t, location: location);
    }

    testWidgets('circulars: header counts, groups, filters, search and acknowledge in the detail', (t) async {
      await open(t, RoutePaths.circulars);
      expect(find.byType(CircularsScreen), findsOneWidget);
      expect(find.text('1 unread • 2 to acknowledge'), findsOneWidget);
      expect(find.text('THIS WEEK'), findsOneWidget);
      expect(find.text('Parent-teacher meeting this Saturday'), findsOneWidget);

      await t.tap(find.byKey(const ValueKey('circular-filter-toAcknowledge')));
      await t.pumpAndSettle();
      expect(find.text('Library week'), findsNothing);
      expect(find.text('Annual sports day - consent form'), findsOneWidget);

      await t.tap(find.byKey(const ValueKey('circular-filter-all')));
      await t.enterText(find.byType(TextField), 'library');
      await t.pumpAndSettle();
      expect(find.text('Library week'), findsOneWidget);
      expect(find.text('Parent-teacher meeting this Saturday'), findsNothing);

      await t.enterText(find.byType(TextField), '');
      await t.pumpAndSettle();
      await t.tap(find.text('Parent-teacher meeting this Saturday'));
      await t.pumpAndSettle();
      expect(find.byType(CircularDetailScreen), findsOneWidget);
      expect(find.text('CIRCULAR'), findsOneWidget);
      final opened = await getIt<INoticeRepository>().watchNotices(DemoData.aarav.id).first;
      expect(opened.firstWhere((n) => n.id == 'nt_1').read, isTrue);
      // the notification of that notice is read too
      expect(getIt<NotificationsBloc>().state.byId('notice_nt_1')?.read, isTrue);

      await t.tap(find.byKey(const ValueKey('acknowledge-circular')));
      await t.pumpAndSettle();
      expect(find.text('Circular acknowledged'), findsOneWidget);
      expect(find.textContaining('Acknowledged '), findsOneWidget);
    });

    testWidgets('/circulars (the teacher app path) opens the circulars', (t) async {
      await open(t, '/circulars');
      expect(find.byType(CircularsScreen), findsOneWidget);
    });

    testWidgets('an unknown circular shows not found', (t) async {
      await open(t, RoutePaths.circular('missing'));
      expect(find.text('Circular not found'), findsOneWidget);
    });

    testWidgets('LatestCircularCard shows the circular to act on and opens it', (t) async {
      await setUpTestApp(signedIn: true);
      getIt<FamilyBloc>().add(const LoadFamily());
      ignoreOverflow();
      t.view.physicalSize = const Size(402, 874);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      final router = GoRouter(
        initialLocation: '/',
        routes: [
          GoRoute(path: '/', builder: (_, _) => const Scaffold(body: SingleChildScrollView(child: LatestCircularCard()))),
          GoRoute(path: RoutePaths.circularDetail, builder: (_, s) => CircularDetailScreen(id: s.pathParameters['id']!)),
          GoRoute(path: RoutePaths.circulars, builder: (_, _) => const CircularsScreen()),
        ],
      );
      await t.pumpWidget(ParentApp(router: router));
      await t.pumpAndSettle();
      expect(find.text('Latest Circular'), findsOneWidget);
      expect(find.text('Parent-teacher meeting this Saturday'), findsOneWidget);
      expect(find.text('To acknowledge'), findsOneWidget);
      await t.tap(find.text('Parent-teacher meeting this Saturday'));
      await t.pumpAndSettle();
      expect(find.byType(CircularDetailScreen), findsOneWidget);
    });
  });
}
