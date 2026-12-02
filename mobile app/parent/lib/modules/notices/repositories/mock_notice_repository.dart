import 'dart:async';
import '../../../di/demo_data.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/notice_models.dart';
import 'notice_repository_interface.dart';

/// Demo circulars. Notices older than a day start as read; opening / acknowledging is kept in memory.
class MockNoticeRepository implements INoticeRepository {
  MockNoticeRepository(this._cache, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final CacheService _cache;
  final DateTime Function() _clock;
  final Map<String, DateTime> _acked = {};
  final Set<String> _opened = {};
  final _changes = StreamController<void>.broadcast();

  List<Notice> _build(String childId) {
    final today = dateOnly(_clock());
    return [
      for (final n in DemoData.notices(childId, now: _clock()))
        n.copyWith(
          read: _opened.contains(n.id) || _acked.containsKey(n.id) || today.difference(dateOnly(n.date)).inDays >= 1,
          acknowledged: _acked.containsKey(n.id),
          ackAt: _acked[n.id],
        ),
    ];
  }

  @override
  Stream<List<Notice>> watchNotices(String childId) => cacheFirst(
    cache: _cache,
    key: 'notices:$childId',
    fetch: () async {
      await MockLatency.wait();
      return _build(childId);
    },
    refetch: () async => _build(childId),
    refreshOn: _changes.stream,
  );

  @override
  Future<void> markOpened(String noticeId) async {
    if (_opened.add(noticeId)) _changes.add(null);
  }

  @override
  Future<void> acknowledge(String noticeId) async {
    await MockLatency.wait();
    _acked[noticeId] = _clock();
    _changes.add(null);
  }
}
