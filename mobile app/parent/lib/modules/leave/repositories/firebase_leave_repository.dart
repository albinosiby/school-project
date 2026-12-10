import 'dart:io';
import 'dart:typed_data';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:intl/intl.dart';
import 'package:school_sync/school_sync.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/leave_models.dart';
import 'leave_repository_interface.dart';

/// `student_leaves` (§13.3): the guardian applies, the class teacher decides in the teacher app.
/// The display fields the teacher app shows (`type`, `cat`, `daysLabel`, `dateText`, `by`) are written with the request.
/// A slip (photo / PDF) is uploaded first to Storage `schools/{sid}/leave-slips/{classId}/{studentId}/{millis}_{name}`
/// (readable by the guardians, the class teacher and the office) and stored as `attachment` {name, url, path, type, size}
/// plus `attachmentName` for older readers. Once the request is Approved the server marks the child's absences in its
/// dates Excused and writes the count to `excusedMarks` (functions/leaveExcuse.js).
class FirebaseLeaveRepository implements ILeaveRepository {
  FirebaseLeaveRepository(this._session, {FirebaseStorage? storage})
    : _storageOverride = storage;
  final ParentSession _session;
  final FirebaseStorage? _storageOverride;
  FirebaseStorage get _storage => _storageOverride ?? FirebaseStorage.instance;

  @override
  Stream<List<LeaveRequest>> watchLeaves(String childId) => _session
      .col('student_leaves')
      .where('studentId', isEqualTo: childId)
      .snapshots()
      .map((q) {
        final list = [for (final d in q.docs) fromDoc(d.id, d.data())]
          ..sort((a, b) => b.appliedOn.compareTo(a.appliedOn));
        return list;
      });

  /// History plus the attendance base for the impact projection (from `par_attendance`), against the
  /// minimum attendance of the child's grade.
  @override
  Stream<LeaveOverview> watchOverview(String childId) =>
      combineLatest<Object>([
        watchLeaves(childId),
        _session
            .col('par_attendance')
            .where('studentId', isEqualTo: childId)
            .snapshots(),
        _session.watchPolicy(),
        _session.col('students').doc(childId).snapshots(),
      ]).map((both) {
        final policy = both[2] as SchoolPolicy;
        final child = (both[3] as DocumentSnapshot<Json>).data() ?? const {};
        var attended = 0.0, working = 0;
        for (final doc in (both[1] as QuerySnapshot<Json>).docs) {
          final days = doc.data()['days'];
          if (days is! Map) continue;
          for (final code in days.values) {
            working++;
            if (code == 'P' || code == 'L') attended += 1;
            if (code == 'H') attended += 0.5;
          }
        }
        return LeaveOverview(
          history: both[0] as List<LeaveRequest>,
          attendedDays: attended,
          workingDays: working,
          minAttendance: policy.minimumAttendanceFor('${child['grade'] ?? ''}'),
        );
      });

  @override
  Future<LeaveRequest> apply({
    required String childId,
    required DateTime from,
    required DateTime to,
    required String reason,
    LeaveType type = LeaveType.other,
    LeaveSlipFile? attachment,
  }) async {
    final child = await _session.student(childId);
    final f = dateOnly(from), t = dateOnly(to);
    final days = t.difference(f).inDays + 1;
    final fmt = DateFormat('MMM d');
    final now = DateTime.now();
    final medical =
        type == LeaveType.medical ||
        RegExp(
          r'sick|fever|ill|doctor|hospital|medical',
          caseSensitive: false,
        ).hasMatch(reason);
    final ref = _session.col('student_leaves').doc();
    final classId = '${child['classId'] ?? ''}';
    final slip = attachment == null
        ? null
        : await _upload(childId, classId, attachment);
    final data = {
      'studentId': childId,
      'classId': classId,
      'name': '${child['name'] ?? ''}',
      'roll': child['roll'] ?? 0,
      'from': isoDay(f),
      'to': isoDay(t),
      'days': days,
      'daysLabel': days == 1 ? '1 Day' : '$days Days',
      'dateText': days == 1
          ? fmt.format(f)
          : '${fmt.format(f)} – ${fmt.format(t)}',
      'reason': reason.trim(),
      'type': medical
          ? 'Medical Leave'
          : type == LeaveType.familyEvent
          ? 'Family Event'
          : 'Personal Leave',
      'leaveType': type.name,
      if (slip != null) 'attachmentName': slip['name'],
      'attachment': ?slip,
      'cat': medical ? 'medical' : 'leave',
      'by':
          '${_session.user['name'] ?? child['guardian'] ?? 'Parent'} (${child['relation'] ?? 'Parent'})',
      'status': 'Pending',
      'parentUid': _session.uid,
      'appliedOn': isoDay(now),
      'createdAt': now.toUtc().toIso8601String(),
      'updatedAt': now.toUtc().toIso8601String(),
      'updatedBy': _session.uid,
    };
    try {
      await ref.set(data);
    } on FirebaseException catch (e) {
      if (slip != null) await _discard('${slip['path']}');
      throw AppException(
        message: e.code == 'permission-denied'
            ? 'Could not send the request for this child.'
            : 'Could not send the request. Try again.',
      );
    }
    return fromDoc(ref.id, data);
  }

  /// Uploads [f] into the child's leave-slips folder; returns the `attachment` map.
  Future<Json> _upload(String childId, String classId, LeaveSlipFile f) async {
    final problem = f.problem;
    if (problem != null) throw AppException(message: problem);
    final sid = _session.schoolId;
    if (sid.isEmpty || classId.isEmpty)
      throw AppException(message: 'Sign in again to send a leave request.');
    final path =
        'schools/$sid/leave-slips/$classId/$childId/${DateTime.now().millisecondsSinceEpoch}_${LeaveSlipFile.safeName(f.name)}';
    final ref = _storage.ref(path);
    final meta = SettableMetadata(contentType: f.type);
    try {
      if (f.bytes != null) {
        await ref.putData(Uint8List.fromList(f.bytes!), meta);
      } else if (f.path != null) {
        await ref.putFile(File(f.path!), meta);
      } else {
        throw AppException(message: '${f.name} could not be read.');
      }
      return {
        'name': f.name,
        'url': await ref.getDownloadURL(),
        'path': path,
        'type': f.type,
        'size': f.size,
      };
    } on FirebaseException catch (e) {
      throw AppException(
        message: e.code == 'unauthorized'
            ? 'The slip could not be uploaded for this child.'
            : 'Upload failed. Check your connection and try again.',
      );
    }
  }

  Future<void> _discard(String path) async {
    try {
      await _storage.ref(path).delete();
    } catch (_) {
      // an orphaned upload is harmless; the request error matters more
    }
  }

  static Json _att(Json d) => d['attachment'] is Map
      ? Map<String, dynamic>.from(d['attachment'] as Map)
      : const {};
  static String? _attachmentName(Json d) {
    final name = '${_att(d)['name'] ?? d['attachmentName'] ?? ''}';
    return name.isEmpty ? null : name;
  }

  static LeaveRequest fromDoc(String id, Json d) {
    final from = parseDay(d['from']) ?? today();
    return LeaveRequest(
      id: id,
      childId: '${d['studentId'] ?? ''}',
      from: from,
      to: parseDay(d['to']) ?? from,
      reason: '${d['reason'] ?? ''}',
      appliedOn: parseDay(d['appliedOn']) ?? parseTime(d['createdAt']) ?? from,
      status: switch ('${d['status'] ?? ''}'.toLowerCase()) {
        'approved' => LeaveStatus.approved,
        'rejected' => LeaveStatus.rejected,
        _ => LeaveStatus.pending,
      },
      reviewerNote: '${d['decisionNote'] ?? ''}'.isEmpty
          ? null
          : '${d['decisionNote']}',
      type:
          LeaveType.values.asNameMap()['${d['leaveType']}'] ??
          ('${d['cat']}' == 'medical' ? LeaveType.medical : LeaveType.other),
      attachment: _attachmentName(d),
      attachmentUrl:
          _att(d)['url'] is String && '${_att(d)['url']}'.startsWith('http')
          ? '${_att(d)['url']}'
          : null,
      attachmentType: '${_att(d)['type'] ?? ''}'.isEmpty
          ? null
          : '${_att(d)['type']}',
      excusedMarks: (d['excusedMarks'] as num?)?.toInt(),
      reviewer: '${d['status'] ?? 'Pending'}' == 'Pending'
          ? null
          : 'Class teacher',
    );
  }
}
