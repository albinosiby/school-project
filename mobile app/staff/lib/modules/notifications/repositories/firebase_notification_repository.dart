import '../../../utils/services/firebase/staff_session.dart';
import '../models/notification_models.dart';
import 'notification_repository_interface.dart';

/// `stf_notifications where uid == auth uid orderBy at desc limit 50` (needs the composite index uid + at desc).
class FirebaseNotificationRepository implements INotificationRepository {
  FirebaseNotificationRepository(this._session);
  final StaffSession _session;

  @override
  Stream<List<StaffNotification>> watch() => _session.whenReady(
    () => _session
        .col('stf_notifications')
        .where('uid', isEqualTo: _session.uid)
        .orderBy('at', descending: true)
        .limit(50)
        .snapshots()
        .map((q) => [for (final d in q.docs) StaffNotification.fromJson(d.data(), id: d.id)]),
  );

  @override
  Future<void> markRead(String id) => _session.col('stf_notifications').doc(id).update(readPatch(uid: _session.uid, at: nowUtc()));
}
