import '../../../utils/services/firebase/staff_session.dart';
import '../models/notice_models.dart';
import 'notice_repository_interface.dart';

/// `com_notices where status == "Published"` (the only notice query both the staff and the crew rules allow), filtered by
/// audience on the device.
class FirebaseNoticeRepository implements INoticeRepository {
  FirebaseNoticeRepository(this._session);
  final StaffSession _session;

  @override
  Stream<List<Notice>> watch() => _session.whenReady(
    () => _session.col('com_notices').where('status', isEqualTo: 'Published').snapshots().map((q) {
      final u = _session.user!;
      return [
        for (final d in q.docs)
          if (Notice.fromJson(d.data(), id: d.id) case final n when n.visibleTo(u.role, staffId: u.staffId)) n,
      ]..sort(noticeOrder);
    }),
  );
}
