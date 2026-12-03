import 'dart:async';
import 'package:driver_app/config/routes/routes.dart';
import 'package:driver_app/constants/app_constants.dart';
import 'package:driver_app/di/injection.dart';
import 'package:driver_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:driver_app/utils/exceptions/app_exception.dart';
import 'package:driver_app/utils/services/firebase/crew_session.dart';
import 'package:driver_app/utils/services/firebase/push_notification_service.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'helpers/pump_app.dart';

/// Firebase Cloud Messaging stand-in: a fixed token, controllable streams, records what the app asked for.
class FakeMessaging implements PushMessaging {
  FakeMessaging({this.token = 'tok_1', this.allowed = true});
  String? token;
  bool allowed;
  int permissionRequests = 0, tokenDeletes = 0;
  PushMessage? initial;
  final refresh = StreamController<String>.broadcast();
  final messages = StreamController<PushMessage>.broadcast();
  final opened = StreamController<PushMessage>.broadcast();

  @override
  Future<bool> requestPermission() async {
    permissionRequests++;
    return allowed;
  }

  @override
  Future<void> setForegroundPresentation() async {}
  @override
  Future<String?> getToken() async => token;
  @override
  Stream<String> get onTokenRefresh => refresh.stream;
  @override
  Stream<PushMessage> get onMessage => messages.stream;
  @override
  Stream<PushMessage> get onMessageOpenedApp => opened.stream;
  @override
  Future<PushMessage?> getInitialMessage() async => initial;
  @override
  Future<void> deleteToken() async => tokenDeletes++;
}

class FakeNotifier implements ForegroundNotifier {
  final shown = <PushMessage>[];
  @override
  Future<bool> init(void Function(String route) onTap) async => true;
  @override
  Future<void> show(PushMessage m) async => shown.add(m);
}

void main() {
  group('push data.route allow-list', () {
    test('the routes the server sends the driver open as they are', () {
      for (final r in ['/home', '/notices', '/notices/ntc_5', '/notices/abc-DEF_1', '/profile/leave', '/profile/attendance']) {
        expect(RoutePaths.pushTarget(r), r, reason: r);
      }
      expect(RoutePaths.pushTarget(' /notices '), '/notices');
    });

    test('anything else falls back to /home', () {
      for (final r in [
        null, '', '/', '/trips', '/students', '/profile', '/profile/leave/apply', '/profile/edit', '/notifications', '/leave',
        '/attendance', '/bus', '/notices/', '/notices/a/b', '/notices/x?y=1', '/notices/../trips', 'https://evil.example/home', 'home', '/login',
      ]) {
        expect(RoutePaths.pushTarget(r), RoutePaths.home, reason: '$r');
      }
    });
  });

  group('FCM token on Firestore', () {
    late FakeFirebaseFirestore db;
    late FakeMessaging messaging;
    late FakeNotifier notifier;
    late PushNotificationService push;
    const uid = 'uid_d1';

    Future<Map<String, Map<String, dynamic>>> tokens([String u = uid]) async {
      final q = await db.collection('users/$u/fcm_tokens').get();
      return {for (final d in q.docs) d.id: d.data()};
    }

    setUp(() {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      db = FakeFirebaseFirestore();
      messaging = FakeMessaging();
      notifier = FakeNotifier();
      push = PushNotificationService(messaging: messaging, firestore: db, notifier: notifier);
    });
    tearDown(() => debugDefaultTargetPlatformOverride = null);

    test('start writes exactly {token, app: driver, platform, updatedAt} at users/{uid}/fcm_tokens/{token}', () async {
      await push.start(uid);
      final docs = await tokens();
      expect(docs.keys, ['tok_1']);
      final d = docs['tok_1']!;
      expect(d.keys.toSet(), {'token', 'app', 'platform', 'updatedAt'});
      expect(d['token'], 'tok_1');
      expect(d['app'], 'driver');
      expect(d['platform'], 'android');
      expect(DateTime.parse(d['updatedAt'] as String).isUtc, isTrue);
      expect(messaging.permissionRequests, 1);
      // a repeated start for the same driver does nothing (no second prompt)
      await push.start(uid);
      expect(messaging.permissionRequests, 1);
    });

    test('a refreshed token replaces the old doc', () async {
      await push.start(uid);
      messaging.refresh.add('tok_2');
      await pumpEventQueue();
      final docs = await tokens();
      expect(docs.keys, ['tok_2']);
      expect(docs['tok_2']!['app'], 'driver');
    });

    test('permission denied: no token is saved', () async {
      messaging.allowed = false;
      await push.start(uid);
      expect(await tokens(), isEmpty);
    });

    test('stop deletes the token doc and the device token', () async {
      await push.start(uid);
      await push.stop();
      expect(await tokens(), isEmpty);
      expect(messaging.tokenDeletes, 1);
    });

    test('foreground pushes are posted as notifications; tapped ones (also the launch one) give their route', () async {
      messaging.initial = (title: 'Notice', body: 'Read me', route: '/notices/ntc_1');
      await push.start(uid);
      final routes = <String>[];
      final sub = push.openedRoutes.listen(routes.add);
      messaging.messages.add((title: 'Leave approved', body: '3 Dec', route: '/profile/leave'));
      messaging.opened.add((title: 'Attendance', body: '', route: '/profile/attendance'));
      await pumpEventQueue();
      expect(notifier.shown.map((m) => m.title), ['Leave approved']);
      expect(routes, ['/notices/ntc_1', '/profile/attendance']);
      await sub.cancel();
    });
  });

  group('sign-in / sign-out hooks', () {
    const sid = 'sch_1', uid = 'uid_d1';

    test('signing in registers the token; signing out deletes it while still signed in', () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      addTearDown(() => debugDefaultTargetPlatformOverride = null);
      final db = FakeFirebaseFirestore();
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'driver', 'crewId': 'crw_001', 'email': 'rajesh@school.edu', 'name': 'Rajesh Kumar'});
      await db.doc('schools/$sid/tr_crew/crw_001').set({'name': 'Rajesh Kumar', 'role': 'driver', 'busId': 'bus_01'});
      final auth = MockFirebaseAuth(mockUser: MockUser(uid: uid, email: 'rajesh@school.edu'));
      final messaging = FakeMessaging();
      final push = PushNotificationService(messaging: messaging, firestore: db, notifier: FakeNotifier());
      final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth), push);

      await repo.signIn('rajesh@school.edu', 'secret123', schoolId: sid, schoolName: 'Greenfield (test)');
      await pumpEventQueue();
      expect((await db.doc('users/$uid/fcm_tokens/tok_1').get()).data()!['app'], 'driver');

      await repo.signOut();
      expect((await db.doc('users/$uid/fcm_tokens/tok_1').get()).exists, isFalse);
      expect(messaging.tokenDeletes, 1);
      expect(auth.currentUser, isNull);
    });

    test('a refused bus helper never registers a token', () async {
      final db = FakeFirebaseFirestore();
      await db.doc('users/uid_h1').set({'schoolId': sid, 'role': 'attendant', 'crewId': 'crw_002', 'email': 'sunita@school.edu', 'name': 'Sunita Devi'});
      final auth = MockFirebaseAuth(mockUser: MockUser(uid: 'uid_h1', email: 'sunita@school.edu'));
      final messaging = FakeMessaging();
      final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth), PushNotificationService(messaging: messaging, firestore: db, notifier: FakeNotifier()));
      await expectLater(repo.signIn('sunita@school.edu', 'secret123', schoolId: sid, schoolName: 'Greenfield (test)'), throwsA(anything));
      await pumpEventQueue();
      expect(messaging.permissionRequests, 0);
      expect((await db.collection('users/uid_h1/fcm_tokens').get()).docs, isEmpty);
    });

    test('a driver who picked the wrong school is signed out again and never registers a token', () async {
      final db = FakeFirebaseFirestore();
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'driver', 'crewId': 'crw_001', 'email': 'rajesh@school.edu', 'name': 'Rajesh Kumar'});
      final auth = MockFirebaseAuth(mockUser: MockUser(uid: uid, email: 'rajesh@school.edu'));
      final messaging = FakeMessaging();
      final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth), PushNotificationService(messaging: messaging, firestore: db, notifier: FakeNotifier()));
      await expectLater(
        repo.signIn('rajesh@school.edu', 'secret123', schoolId: 'sch_other', schoolName: 'Other School'),
        throwsA(isA<AppException>().having((e) => e.message, 'message', AppConstants.notAtSchool('Other School'))),
      );
      await pumpEventQueue();
      expect(auth.currentUser, isNull);
      expect(messaging.permissionRequests, 0);
      expect((await db.collection('users/$uid/fcm_tokens').get()).docs, isEmpty);
    });
  });

  test('the local demo backend registers the no-op push service', () async {
    await setUpTestApp();
    expect(getIt<IPushNotificationService>(), isA<NoopPushNotificationService>());
  });
}
