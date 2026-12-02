import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/notice_models.dart';
import 'notice_repository_interface.dart';

/// School circulars for parents: `com_notices` with `parentVisible` (set by a Cloud Function) for the child's grade,
/// plus targeted notices (selected classes or people, never parent-visible) known only from the guardian's
/// `par_notifications` row. A notice is unread while its row (it carries `noticeId`) is unread.
/// Acknowledging writes `com_notices/{id}/acks/{uid}`; the function counts it on the admin's notice.
class FirebaseNoticeRepository implements INoticeRepository {
  FirebaseNoticeRepository(this._session);
  final ParentSession _session;
  final Map<String, DateTime?> _acked = {};
  final Set<String> _opened = {};
  final _changes = StreamController<void>.broadcast();

  @override
  Stream<List<Notice>> watchNotices(String childId) {
    // re-emits on notice / notification-row changes and right after this parent opens or acknowledges one
    late final StreamController<List<Notice>> out;
    final subs = <StreamSubscription<Object?>>[];
    QuerySnapshot<Json>? notices;
    List<QueryDocumentSnapshot<Json>>? rows;
    var grade = '', section = '';
    Future<void> emit() async {
      final q = notices, r = rows;
      if (q == null || r == null || out.isClosed) return;
      final list = await _build(q, r, grade, section);
      if (!out.isClosed) out.add(list);
    }

    out = StreamController<List<Notice>>(
      onListen: () async {
        try {
          final child = await _session.student(childId);
          grade = '${child['grade'] ?? ''}';
          section = '${child['section'] ?? ''}';
        } catch (e, st) {
          if (!out.isClosed) out.addError(e, st);
          return;
        }
        subs
          ..add(
            _session.col('com_notices').where('parentVisible', isEqualTo: true).snapshots().listen((q) {
              notices = q;
              emit();
            }, onError: out.addError),
          )
          ..add(
            _session.col('par_notifications').where('uid', isEqualTo: _session.uid).snapshots().listen(
              (q) {
                rows = q.docs;
                emit();
              },
              onError: (Object _) {
                // read state is a nicety: without the rows every notice reads as read
                rows ??= const [];
                emit();
              },
            ),
          )
          ..add(_changes.stream.listen((_) => emit()));
      },
      onCancel: () async {
        for (final s in subs) {
          await s.cancel();
        }
      },
    );
    return out.stream;
  }

  Future<List<Notice>> _build(QuerySnapshot<Json> q, List<QueryDocumentSnapshot<Json>> rows, String grade, String section) async {
    final uid = _session.uid;
    // notice id -> its notification rows (one per child for siblings)
    final byNotice = <String, List<Json>>{};
    for (final r in rows) {
      final id = noticeIdOfRow(r.id, r.data(), uid);
      if (id != null) (byNotice[id] ??= []).add(r.data());
    }
    bool unread(String id) => !_opened.contains(id) && (byNotice[id]?.any((d) => d['read'] != true) ?? false);

    final out = <Notice>[];
    final seen = <String>{};
    for (final doc in q.docs) {
      final d = doc.data();
      final grades = [for (final g in (d['grades'] as List?) ?? const []) '$g'];
      // a notice the function delivered to this guardian is theirs even when the grade labels do not name the child
      if (!forClass(grades, grade, section) && !byNotice.containsKey(doc.id)) continue;
      if (!_acked.containsKey(doc.id)) {
        try {
          final ack = await doc.reference.collection('acks').doc(uid).get();
          if (ack.exists) _acked[doc.id] = parseTime(ack.data()?['at']);
        } catch (_) {} // offline with nothing cached: shown as not acknowledged yet
      }
      seen.add(doc.id);
      out.add(
        fromDoc(doc.id, d, acknowledged: _acked.containsKey(doc.id), ackAt: _acked[doc.id], read: !unread(doc.id)),
      );
    }
    for (final e in byNotice.entries) {
      if (seen.contains(e.key)) continue;
      out.add(fromRow(e.key, e.value.first, read: !unread(e.key)));
    }
    out.sort((a, b) => b.date.compareTo(a.date));
    return out;
  }

  @override
  Future<void> acknowledge(String noticeId) async {
    final at = nowUtc();
    await _session.col('com_notices').doc(noticeId).collection('acks').doc(_session.uid).set({
      'at': at,
      'studentIds': _session.studentIds,
    });
    _acked[noticeId] = parseTime(at) ?? DateTime.now();
    _opened.add(noticeId);
    _changes.add(null);
  }

  /// Marks this guardian's notification row for the notice read; a Cloud Function turns that into one read
  /// receipt on the notice (functions/noticeReceipts.js). Best effort: reading never fails because of it.
  @override
  Future<void> markOpened(String noticeId) async {
    if (_opened.add(noticeId)) _changes.add(null);
    try {
      final q = await _session
          .col('par_notifications')
          .where('uid', isEqualTo: _session.uid)
          .where('noticeId', isEqualTo: noticeId)
          .where('read', isEqualTo: false)
          .get();
      for (final d in q.docs) {
        await d.reference.update({'read': true});
      }
    } catch (_) {}
  }

  /// The notice a `par_notifications` row is about: its `noticeId` (appMessaging.js), or the older
  /// `ntc_{noticeId}_{uid}` row id.
  static String? noticeIdOfRow(String id, Json d, String uid) {
    final field = '${d['noticeId'] ?? ''}';
    if (field.isNotEmpty) return field;
    return id.startsWith('ntc_') && id.endsWith('_$uid') && id.length > 5 + uid.length
        ? id.substring(4, id.length - uid.length - 1)
        : null;
  }

  /// The notice's `grades` labels ("Grade 8-A", "Grade 9", "10-B") include the child's class; no labels = whole school.
  /// Same rule as the function that sends the push (functions/parent.js `schoolParents`).
  static bool forClass(List<String> grades, String grade, String section) {
    if (grades.isEmpty || grade.isEmpty) return true;
    for (final g in grades) {
      final m = RegExp(r'(\d+)\s*-?\s*([A-Z])?\b', caseSensitive: false).firstMatch(g);
      if (m == null) continue;
      if (m[1] != grade) continue;
      if (m[2] == null || m[2]!.toUpperCase() == section.toUpperCase()) return true;
    }
    return false;
  }

  static NoticeCategory categoryOf(Json d) {
    if (d['urgent'] == true) return NoticeCategory.urgent;
    final c = '${d['category'] ?? ''}'.toLowerCase();
    if (c.contains('holiday')) return NoticeCategory.holiday;
    if (c.contains('exam') || c.contains('result')) return NoticeCategory.exam;
    if (c.contains('event') || c.contains('sport') || c.contains('celebration')) return NoticeCategory.event;
    return NoticeCategory.general;
  }

  /// A parent-visible `com_notices` doc. Every one of them can be acknowledged (the ack rule allows it).
  static Notice fromDoc(String id, Json d, {bool acknowledged = false, DateTime? ackAt, bool read = true}) {
    final att = '${d['attachment'] ?? ''}';
    final audience = '${d['targetSummary'] ?? ''}'.isNotEmpty ? '${d['targetSummary']}' : '${d['audience'] ?? ''}';
    return Notice(
      id: id,
      title: '${d['title'] ?? ''}',
      body: '${d['body'] ?? ''}',
      date: parseTime(d['sentAt']) ?? parseTime(d['updatedAt']) ?? DateTime.now(),
      from: '${d['author'] ?? ''}'.isEmpty ? 'School Office' : '${d['author']}',
      category: categoryOf(d),
      requiresAck: true,
      acknowledged: acknowledged,
      ackAt: ackAt,
      read: read,
      pinned: d['pinned'] == true,
      office: '${d['category'] ?? ''}',
      audience: audience,
      attachment: att.isEmpty ? null : att,
      attachmentSize: '${d['attachmentSize'] ?? ''}',
    );
  }

  /// A targeted notice from the guardian's notification row (the notice itself is not readable for parents).
  static Notice fromRow(String noticeId, Json d, {bool read = true}) {
    final raw = '${d['title'] ?? ''}';
    final urgent = RegExp(r'^urgent\b:?\s*', caseSensitive: false);
    return Notice(
      id: noticeId,
      title: raw.replaceFirst(urgent, ''),
      body: '${d['body'] ?? ''}',
      date: parseTime(d['at']) ?? DateTime.now(),
      from: 'School Office',
      category: urgent.hasMatch(raw) ? NoticeCategory.urgent : NoticeCategory.general,
      read: read,
      deliveredOnly: true,
    );
  }
}
