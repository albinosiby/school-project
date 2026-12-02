import 'package:cloud_firestore/cloud_firestore.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../../teachers/models/teacher_models.dart';
import '../../teachers/repositories/teachers_repository_interface.dart';
import '../models/ptm_models.dart';
import 'ptm_repository_interface.dart';

/// Parent-teacher meeting requests (data contract §13.7a). The parent sends `ptm_requests/ptr_{uid}_{epochMs}` to one
/// of the child's teachers (class teacher + timetable); the teacher schedules (time + room or Google Meet link),
/// declines, cancels or completes it. The parent may only cancel (Requested / Scheduled) or record `joinedAt`.
class FirebasePtmRepository implements IPtmRepository {
  FirebasePtmRepository(this._session, this._teachers);
  final ParentSession _session;
  final ITeachersRepository _teachers;

  CollectionReference<Json> get _requests => _session.col('ptm_requests');

  /// Exactly the keys a parent may create (rules check them with `hasOnly`).
  static const createKeys = {
    'id',
    'studentId',
    'classId',
    'studentName',
    'teacherId',
    'teacher',
    'parentUid',
    'parentName',
    'mode',
    'agenda',
    'preferred',
    'status',
    'requestedAt',
    'updatedAt',
    'updatedBy',
  };

  Stream<List<Teacher>> _teachersOf(String childId) => _teachers
      .watchTeachers(childId)
      .map((t) => [t.classTeacher, ...t.faculty].where((t) => t.id.isNotEmpty).toList());

  @override
  Stream<PtmData> watchMeetings(String childId) {
    final teachers = _teachersOf(childId).map<Object>((t) => t);
    final requests = _session.whenReady(() => _requests.where('studentId', isEqualTo: childId).snapshots());
    return combineLatest<Object>([teachers, requests]).map((v) {
      final list = v[0] as List<Teacher>;
      Teacher? byId(String id) => list.where((t) => t.id == id).firstOrNull;
      return PtmData(
        teachers: list,
        meetings: [
          for (final d in (v[1] as QuerySnapshot<Json>).docs)
            meetingFromDoc(d.id, d.data(), childId, byId('${d.data()['teacherId'] ?? ''}')),
        ],
      );
    });
  }

  @override
  Future<Meeting> request({
    required String childId,
    required String teacherId,
    required MeetingMode mode,
    required String agenda,
    String? preferred,
  }) async {
    final teacher = (await _teachersOf(childId).first).where((t) => t.id == teacherId).firstOrNull;
    if (teacher == null) throw AppException(message: 'This teacher does not teach your child. Choose another teacher.');
    final child = await _session.student(childId);
    final now = DateTime.now();
    final id = 'ptr_${_session.uid}_${now.millisecondsSinceEpoch}';
    final data = requestDoc(
      id: id,
      childId: childId,
      classId: '${child['classId'] ?? ''}',
      studentName: '${child['name'] ?? ''}',
      teacherId: teacherId,
      teacher: teacher.name,
      parentUid: _session.uid,
      parentName: '${_session.user['name'] ?? _session.user['email'] ?? ''}',
      mode: mode,
      agenda: agenda,
      preferred: preferred,
      at: now,
    );
    await _write(() => _requests.doc(id).set(data), 'Could not send the request. Please try again.');
    return meetingFromDoc(id, data, childId, teacher);
  }

  /// The create payload of a request: the keys of [createKeys] only (`preferred` only when given).
  static Json requestDoc({
    required String id,
    required String childId,
    required String classId,
    required String studentName,
    required String teacherId,
    required String teacher,
    required String parentUid,
    required String parentName,
    required MeetingMode mode,
    required String agenda,
    String? preferred,
    required DateTime at,
  }) {
    final iso = at.toUtc().toIso8601String();
    final pref = (preferred ?? '').trim();
    return {
      'id': id,
      'studentId': childId,
      'classId': classId,
      'studentName': _cap(studentName, 250),
      'teacherId': teacherId,
      'teacher': _cap(teacher, 120),
      'parentUid': parentUid,
      'parentName': _cap(parentName, 250),
      'mode': mode.wire,
      'agenda': _cap(agenda.trim(), 1000),
      if (pref.isNotEmpty) 'preferred': _cap(pref, 200),
      'status': MeetingStatus.requested.wire,
      'requestedAt': iso,
      'updatedAt': iso,
      'updatedBy': parentUid,
    };
  }

  static String _cap(String s, int max) => s.length <= max ? s : s.substring(0, max);

  @override
  Future<void> cancel({required String childId, required String meetingId}) async {
    final doc = (await _requests.doc(meetingId).get()).data();
    final status = MeetingStatus.fromWire(doc?['status']);
    if (doc == null || (status != MeetingStatus.requested && status != MeetingStatus.scheduled)) {
      throw AppException(message: 'This meeting can no longer be cancelled.');
    }
    await _write(
      () => _requests.doc(meetingId).update({
        'status': MeetingStatus.cancelled.wire,
        'cancelledBy': 'parent',
        'cancelledAt': nowUtc(),
        'updatedAt': nowUtc(),
        'updatedBy': _session.uid,
      }),
      'This meeting can no longer be cancelled.',
    );
  }

  @override
  Future<void> recordJoin({required String childId, required String meetingId}) async {
    try {
      await _requests.doc(meetingId).update({'joinedAt': nowUtc(), 'updatedAt': nowUtc(), 'updatedBy': _session.uid});
    } catch (_) {
      // the join itself (opening the Meet link) matters more than the record
    }
  }

  Future<void> _write(Future<void> Function() write, String denied) async {
    try {
      await write();
    } on FirebaseException catch (e) {
      if (e.code == 'permission-denied') throw AppException(message: denied);
      rethrow;
    }
  }

  static String? _text(Object? v) {
    final s = '${v ?? ''}'.trim();
    return s.isEmpty ? null : s;
  }

  static Meeting meetingFromDoc(String id, Json d, String childId, Teacher? teacher) {
    final mode = MeetingMode.fromWire(d['mode']);
    final link = _text(d['link']);
    final requestedAt = parseTime(d['requestedAt']) ?? parseTime(d['updatedAt']) ?? DateTime.now();
    return Meeting(
      id: id,
      childId: childId,
      teacherId: '${d['teacherId'] ?? ''}',
      teacherName: _text(d['teacher']) ?? teacher?.name ?? 'Teacher',
      teacherRole: teacherRoleOf(teacher),
      title: meetingTitle(teacher),
      agenda: '${d['agenda'] ?? ''}'.trim(),
      preferred: _text(d['preferred']),
      mode: mode,
      status: MeetingStatus.fromWire(d['status']),
      requestedAt: requestedAt,
      start: parseTime(d['startMs']) ?? parseTime(d['start']),
      mins: d['mins'] is int ? d['mins'] as int : (d['mins'] is num ? (d['mins'] as num).toInt() : null),
      room: _text(d['room']),
      link: link != null && link.startsWith('https://') ? link : null,
      note: _text(d['note']),
      declineReason: _text(d['declineReason']),
      cancelledBy: _text(d['cancelledBy']),
      cancelReason: _text(d['cancelReason']),
      minutes: _text(d['minutes']),
      joinedAt: parseTime(d['joinedAt']),
      updatedAt: parseTime(d['updatedAt']),
    );
  }
}
