import '../models/notice_models.dart';

abstract class INoticeRepository {
  /// Cache-first: published notices addressed to the signed-in member (office staff or bus helper), pinned first.
  Stream<List<Notice>> watch();
}
