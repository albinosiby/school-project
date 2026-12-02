import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

/// A push message reduced to what the app shows: title, body and the screen to open (`data.route`).
typedef PushMessage = ({String title, String body, String? route});

/// Push notifications for the signed-in driver. Only the Firebase build has real ones ([PushNotificationService]);
/// the local demo backend registers [NoopPushNotificationService].
abstract class IPushNotificationService {
  /// Messages that arrive while the app is open and could not be posted as a system notification.
  Stream<PushMessage> get foregroundMessages;

  /// Routes of notifications the driver tapped (`data.route`, not yet checked against the allow-list).
  Stream<String> get openedRoutes;

  /// Call after sign-in (and session restore). Never throws: notifications are optional for using the app.
  Future<void> start(String uid);

  /// Call before sign-out, while still signed in (the token doc can only be deleted then).
  Future<void> stop();
}

/// Local / demo backend: no push.
class NoopPushNotificationService implements IPushNotificationService {
  @override
  Stream<PushMessage> get foregroundMessages => const Stream.empty();
  @override
  Stream<String> get openedRoutes => const Stream.empty();
  @override
  Future<void> start(String uid) async {}
  @override
  Future<void> stop() async {}
}

/// The parts of Firebase Cloud Messaging the app uses (tests replace it).
abstract class PushMessaging {
  /// Asks for notification permission (Android 13+ / iOS show the prompt only while undecided); true when allowed.
  Future<bool> requestPermission();
  Future<void> setForegroundPresentation();
  Future<String?> getToken();
  Stream<String> get onTokenRefresh;
  Stream<PushMessage> get onMessage;
  Stream<PushMessage> get onMessageOpenedApp;
  Future<PushMessage?> getInitialMessage();
  Future<void> deleteToken();
}

class FirebasePushMessaging implements PushMessaging {
  FirebasePushMessaging([FirebaseMessaging? messaging]) : _m = messaging;
  FirebaseMessaging? _m;
  FirebaseMessaging get _messaging => _m ??= FirebaseMessaging.instance;

  static PushMessage toMessage(RemoteMessage m) => (
    title: m.notification?.title ?? '${m.data['title'] ?? 'School update'}',
    body: m.notification?.body ?? '${m.data['body'] ?? ''}',
    route: (m.data['route'] as String?)?.isNotEmpty == true ? m.data['route'] as String : null,
  );

  @override
  Future<bool> requestPermission() async {
    final s = await _messaging.requestPermission(alert: true, badge: true, sound: true);
    return s.authorizationStatus == AuthorizationStatus.authorized || s.authorizationStatus == AuthorizationStatus.provisional;
  }

  @override
  Future<void> setForegroundPresentation() => _messaging.setForegroundNotificationPresentationOptions(alert: true, badge: true, sound: true);
  @override
  Future<String?> getToken() => _messaging.getToken();
  @override
  Stream<String> get onTokenRefresh => _messaging.onTokenRefresh;
  @override
  Stream<PushMessage> get onMessage => FirebaseMessaging.onMessage.map(toMessage);
  @override
  Stream<PushMessage> get onMessageOpenedApp => FirebaseMessaging.onMessageOpenedApp.map(toMessage);
  @override
  Future<PushMessage?> getInitialMessage() async {
    final m = await _messaging.getInitialMessage();
    return m == null ? null : toMessage(m);
  }

  @override
  Future<void> deleteToken() => _messaging.deleteToken();
}

/// Posts a push that arrives while the app is open as a system notification (Android shows nothing for those;
/// iOS shows them through the presentation options).
abstract class ForegroundNotifier {
  /// Prepares the channel; [onTap] gets the route of a tapped notification. False when not supported here.
  Future<bool> init(void Function(String route) onTap);
  Future<void> show(PushMessage m);
}

class LocalForegroundNotifier implements ForegroundNotifier {
  /// High-importance Android channel: pushes pop up on screen with sound (the FCM fallback channel only lands quietly
  /// in the tray). The manifest makes it the default for pushes received in the background.
  static const channel = AndroidNotificationChannel(
    'school_updates',
    'School updates',
    description: 'Notices, leave decisions, attendance and transport updates',
    importance: Importance.high,
  );
  final _local = FlutterLocalNotificationsPlugin();
  bool _ready = false;
  int _nextId = 0;

  @override
  Future<bool> init(void Function(String route) onTap) async {
    if (_ready) return true;
    if (kIsWeb || defaultTargetPlatform != TargetPlatform.android) return false;
    await _local.initialize(
      settings: const InitializationSettings(android: AndroidInitializationSettings('@mipmap/ic_launcher')),
      onDidReceiveNotificationResponse: (r) {
        final route = r.payload;
        if (route != null && route.isNotEmpty) onTap(route);
      },
    );
    await _local.resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()?.createNotificationChannel(channel);
    return _ready = true;
  }

  @override
  Future<void> show(PushMessage m) => _local.show(
    id: _nextId++,
    title: m.title,
    body: m.body,
    payload: m.route,
    notificationDetails: NotificationDetails(
      android: AndroidNotificationDetails(
        channel.id,
        channel.name,
        channelDescription: channel.description,
        importance: Importance.high,
        priority: Priority.high,
        styleInformation: BigTextStyleInformation(m.body),
      ),
    ),
  );
}

/// Firebase Cloud Messaging for the signed-in driver.
/// On sign-in: asks for notification permission, saves this device's FCM token at `users/{uid}/fcm_tokens/{token}`
/// (`{token, app: 'driver', platform, updatedAt}`; Cloud Functions send to those) and keeps it fresh.
/// On sign-out: removes the token so the device stops receiving this driver's notifications.
class PushNotificationService implements IPushNotificationService {
  PushNotificationService({PushMessaging? messaging, FirebaseFirestore? firestore, ForegroundNotifier? notifier})
    : _messaging = messaging ?? FirebasePushMessaging(),
      _fs = firestore,
      _notifier = notifier ?? LocalForegroundNotifier();
  final PushMessaging _messaging;
  final ForegroundNotifier _notifier;
  FirebaseFirestore? _fs;
  FirebaseFirestore get _db => _fs ??= FirebaseFirestore.instance;

  final _foreground = StreamController<PushMessage>.broadcast();
  final _opened = StreamController<String>.broadcast();
  final _subs = <StreamSubscription<Object?>>[];
  bool _localReady = false;
  String? _uid, _token, _pendingRoute;

  @override
  Stream<PushMessage> get foregroundMessages => _foreground.stream;

  /// A notification tapped before anyone listened (the app was opened from it) is replayed to the first listener.
  @override
  Stream<String> get openedRoutes => Stream.multi((c) {
    final pending = _pendingRoute;
    _pendingRoute = null;
    if (pending != null) c.add(pending);
    final sub = _opened.stream.listen(c.add, onError: c.addError, onDone: c.close);
    c.onCancel = sub.cancel;
  });

  @override
  Future<void> start(String uid) async {
    if (_uid == uid) return;
    await stop();
    _uid = uid;
    // Web push needs a VAPID key and a service worker; the driver app targets phones.
    if (kIsWeb) return;
    bool current() => _uid == uid; // signed out (or another driver signed in) meanwhile
    try {
      if (!await _messaging.requestPermission() || !current()) return;
      await _messaging.setForegroundPresentation();
      try {
        _localReady = await _notifier.init(_emitOpened);
      } catch (e) {
        debugPrint('local notifications unavailable: $e');
      }
      final token = await _messaging.getToken();
      if (!current()) return;
      if (token != null) await _save(token);
      _subs
        ..add(_messaging.onTokenRefresh.listen(_save))
        ..add(_messaging.onMessage.listen(_onForeground))
        ..add(_messaging.onMessageOpenedApp.listen(_open));
      final initial = await _messaging.getInitialMessage();
      if (initial != null && current()) _open(initial);
    } catch (e) {
      debugPrint('push setup skipped: $e');
    }
  }

  Future<void> _onForeground(PushMessage m) async {
    if (_localReady) {
      try {
        await _notifier.show(m);
        return;
      } catch (e) {
        debugPrint('local notification failed: $e');
      }
    }
    // in-app banner fallback (iOS presents foreground pushes itself)
    if (defaultTargetPlatform == TargetPlatform.android) _foreground.add(m);
  }

  void _open(PushMessage m) {
    final r = m.route;
    if (r != null) _emitOpened(r);
  }

  void _emitOpened(String route) {
    if (_opened.hasListener) {
      _opened.add(route);
    } else {
      _pendingRoute = route;
    }
  }

  Future<void> _save(String token) async {
    final uid = _uid;
    if (uid == null) return;
    final old = _token;
    _token = token;
    try {
      if (old != null && old != token) await _tokenDoc(uid, old).delete();
      await _tokenDoc(uid, token).set({
        'token': token,
        'app': 'driver', // the server sends driver pushes only to tokens of the driver app
        'platform': defaultTargetPlatform.name,
        'updatedAt': DateTime.now().toUtc().toIso8601String(),
      });
    } catch (e) {
      debugPrint('push token save failed: $e');
    }
  }

  DocumentReference<Map<String, dynamic>> _tokenDoc(String uid, String token) => _db.doc('users/$uid/fcm_tokens/$token');

  @override
  Future<void> stop() async {
    for (final s in _subs) {
      await s.cancel();
    }
    _subs.clear();
    final uid = _uid, token = _token;
    _uid = null;
    _token = null;
    _pendingRoute = null;
    if (uid == null || token == null) return;
    try {
      await _tokenDoc(uid, token).delete();
      await _messaging.deleteToken();
    } catch (e) {
      debugPrint('push token cleanup failed: $e');
    }
  }
}
