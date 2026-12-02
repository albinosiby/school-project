import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../../../utils/services/local_storage_service.dart';
import '../../notices/repositories/firebase_notice_repository.dart';
import '../../notices/repositories/notice_repository_interface.dart';
import '../models/notification_models.dart';
import 'notification_repository_interface.dart';

/// The guardian's notification centre from `par_notifications` (rows the Cloud Functions write with every push,
/// data contract §13.4). The parent may only set `read`; "delete" hides a row on this device. Notice rows carry
/// `noticeId` (appMessaging.js): reading one is the notice's read receipt, acknowledging writes through the notice
/// repository.
class FirebaseNotificationRepository implements INotificationRepository {
  FirebaseNotificationRepository(this._session, this._notices, this._storage);
  final ParentSession _session;
  final INoticeRepository _notices;
  final LocalStorageService _storage;
  final _hiddenChanged = StreamController<void>.broadcast();
  final Set<String> _acked = {};
  final Map<String, String> _noticeOf = {};

  String get _hiddenKey => 'notif_hidden:${_session.uid}';
  Set<String> get _hidden => {
    ...?_storage.getString(_hiddenKey)?.split('\n').where((s) => s.isNotEmpty),
  };

  @override
  Stream<List<AppNotification>> watchNotifications() {
    late final StreamController<List<AppNotification>> out;
    final subs = <StreamSubscription<Object?>>[];
    QuerySnapshot<Json>? last;
    void emit() {
      final q = last;
      if (q == null || out.isClosed) return;
      final hidden = _hidden;
      final list = [
        for (final d in q.docs)
          if (!hidden.contains(d.id)) fromDoc(d.id, d.data(), _session.uid, _acked),
      ]..sort((a, b) => b.time.compareTo(a.time));
      for (final n in list) {
        if (n.noticeId != null) _noticeOf[n.id] = n.noticeId!;
      }
      out.add(list);
    }

    out = StreamController<List<AppNotification>>(
      onListen: () => subs
        ..add(
          _session
              .whenReady(
                () => _session
                    .col('par_notifications')
                    .where('uid', isEqualTo: _session.uid)
                    .snapshots(),
              )
              .listen((q) {
                last = q;
                emit();
              }, onError: out.addError),
        )
        ..add(_hiddenChanged.stream.listen((_) => emit())),
      onCancel: () async {
        for (final s in subs) {
          await s.cancel();
        }
      },
    );
    return out.stream;
  }

  @override
  Stream<int> watchUnreadCount() =>
      watchNotifications().map((l) => l.where((n) => !n.read).length);

  @override
  Future<void> markRead(String id) =>
      _session.col('par_notifications').doc(id).update({'read': true});

  @override
  Future<void> markAllRead() async {
    final q = await _session
        .col('par_notifications')
        .where('uid', isEqualTo: _session.uid)
        .where('read', isEqualTo: false)
        .get();
    for (final d in q.docs) {
      await d.reference.update({'read': true});
    }
  }

  @override
  Future<void> delete(String id) async {
    await _storage.setString(_hiddenKey, {..._hidden, id}.join('\n'));
    _hiddenChanged.add(null);
  }

  @override
  Future<void> acknowledge(String id) async {
    final noticeId = _noticeOf[id] ?? noticeIdOf(id, _session.uid);
    if (noticeId != null) await _notices.acknowledge(noticeId);
    _acked.add(id);
    await markRead(id);
  }

  /// `ntc_{noticeId}_{uid}` -> noticeId (rows written before notices carried `noticeId`).
  static String? noticeIdOf(String id, String uid) => FirebaseNoticeRepository.noticeIdOfRow(id, const {}, uid);

  static AppNotification fromDoc(
    String id,
    Json d,
    String uid,
    Set<String> acked,
  ) {
    final noticeId = FirebaseNoticeRepository.noticeIdOfRow(id, d, uid);
    final title = '${d['title'] ?? ''}';
    final urgent = title.toLowerCase().startsWith('urgent');
    final route = '${d['route'] ?? ''}';
    final body = '${d['body'] ?? ''}';
    return AppNotification(
      id: id,
      type: '${d['type'] ?? ''}',
      title: title,
      body: body,
      summary: body.isEmpty ? null : body,
      time: parseTime(d['at']) ?? parseTime(d['createdAt']) ?? DateTime.now(),
      actionLabel: route.isEmpty ? null : 'Open',
      actionRoute: route.isEmpty ? null : route,
      noticeId: noticeId,
      requiresAck: noticeId != null && urgent,
      acknowledged: acked.contains(id),
      read: d['read'] == true,
    );
  }
}
