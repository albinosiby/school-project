import 'dart:async';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../../teachers/repositories/teachers_demo_data.dart';
import '../models/ptm_models.dart';
import 'ptm_demo_data.dart';
import 'ptm_repository_interface.dart';

/// In-memory meeting requests. Writes change the per-child state and push fresh data through [watchMeetings].
class MockPtmRepository implements IPtmRepository {
  MockPtmRepository(this._cache);
  final CacheService _cache;
  final Map<String, List<Meeting>> _meetings = {};
  final _changes = StreamController<void>.broadcast();

  List<Meeting> _meetingsOf(String childId) => _meetings[childId] ??= PtmDemoData.meetings(childId);

  PtmData _build(String childId) =>
      PtmData(meetings: List.unmodifiable(_meetingsOf(childId)), teachers: TeachersDemoData.forChild(childId).faculty);

  @override
  Stream<PtmData> watchMeetings(String childId) => cacheFirst(
    cache: _cache,
    key: 'ptm:$childId',
    fetch: () async {
      await MockLatency.wait();
      return _build(childId);
    },
    refetch: () async => _build(childId),
    refreshOn: _changes.stream,
  );

  Meeting _meeting(String childId, String id) {
    final m = _meetingsOf(childId).where((m) => m.id == id).firstOrNull;
    if (m == null) throw AppException(message: 'Meeting not found.');
    return m;
  }

  void _replace(String childId, Meeting m) {
    final list = _meetingsOf(childId);
    list[list.indexWhere((x) => x.id == m.id)] = m;
    _changes.add(null);
  }

  @override
  Future<Meeting> request({
    required String childId,
    required String teacherId,
    required MeetingMode mode,
    required String agenda,
    String? preferred,
  }) async {
    await MockLatency.wait();
    final teacher = TeachersDemoData.forChild(childId).byId(teacherId);
    if (teacher == null) throw AppException(message: 'This teacher does not teach your child. Choose another teacher.');
    final now = DateTime.now();
    final pref = (preferred ?? '').trim();
    final m = Meeting(
      id: 'ptr_demo_${now.millisecondsSinceEpoch}',
      childId: childId,
      teacherId: teacher.id,
      teacherName: teacher.name,
      teacherRole: teacherRoleOf(teacher),
      title: meetingTitle(teacher),
      agenda: agenda.trim(),
      preferred: pref.isEmpty ? null : pref,
      mode: mode,
      requestedAt: now,
      updatedAt: now,
    );
    _meetingsOf(childId).add(m);
    _changes.add(null);
    return m;
  }

  @override
  Future<void> cancel({required String childId, required String meetingId}) async {
    await MockLatency.wait();
    final m = _meeting(childId, meetingId);
    if (!m.canCancelAt(DateTime.now())) throw AppException(message: 'This meeting can no longer be cancelled.');
    _replace(childId, m.copyWith(status: MeetingStatus.cancelled, cancelledBy: 'parent', updatedAt: DateTime.now()));
  }

  @override
  Future<void> recordJoin({required String childId, required String meetingId}) async {
    final m = _meetingsOf(childId).where((m) => m.id == meetingId).firstOrNull;
    if (m == null || m.status != MeetingStatus.scheduled) return;
    _replace(childId, m.copyWith(joinedAt: DateTime.now()));
  }
}
