import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/data_store.dart';
import '../models/meeting_request_models.dart';
import 'meeting_request_repository_interface.dart';

/// [IMeetingRequestRepository] over the app's [DataStore]: the on-device database with demo requests for the local
/// backend, or the Firestore mirror (`PtmRequestsAdapter` turns each change into the exact keys the rules allow).
class LocalMeetingRequestRepository implements IMeetingRequestRepository {
  LocalMeetingRequestRepository(this._db, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final DataStore _db;
  final DateTime Function() _clock;
  static const collection = 'ptm_requests';

  List<MeetingRequest> _read() => [for (final r in _db.list(collection)) MeetingRequest.fromJson(r)];

  @override
  Stream<List<MeetingRequest>> watchAll() async* {
    yield _read();
    await for (final _ in _db.watch({collection})) {
      yield _read();
    }
  }

  MeetingRequest _get(String id) {
    final r = _db.byId(collection, id);
    if (r == null) throw AppException(message: 'This meeting request is no longer available.');
    return MeetingRequest.fromJson(r);
  }

  void _write(String id, Map<String, dynamic> patch) {
    final now = _clock();
    final saved = _db.update(collection, id, {...patch, 'updatedAt': now.toIso8601String()});
    if (saved == null) throw AppException(message: 'Could not save the meeting. Try again.');
  }

  @override
  Future<void> schedule(String id, ScheduleDraft draft) async {
    final r = _get(id);
    if (!r.isRequested && !r.isScheduled) throw AppException(message: 'This meeting can no longer be scheduled.');
    final now = _clock();
    final errors = draft.errors(now);
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    _write(id, schedulePatch(draft, now));
  }

  @override
  Future<void> decline(String id, String reason) async {
    if (!_get(id).isRequested) throw AppException(message: 'Only a new request can be declined.');
    final err = reasonError(reason, empty: 'Tell the parent why you are declining');
    if (err != null) throw AppException(message: err);
    _write(id, declinePatch(reason, _clock()));
  }

  @override
  Future<void> cancel(String id, String reason) async {
    if (!_get(id).isScheduled) throw AppException(message: 'Only a scheduled meeting can be cancelled.');
    final err = reasonError(reason, empty: 'Tell the parent why the meeting is cancelled');
    if (err != null) throw AppException(message: err);
    _write(id, cancelPatch(reason, _clock()));
  }

  @override
  Future<void> complete(String id, {String minutes = ''}) async {
    if (!_get(id).isScheduled) throw AppException(message: 'Only a scheduled meeting can be marked done.');
    final err = minutesError(minutes);
    if (err != null) throw AppException(message: err);
    _write(id, completePatch(minutes, _clock()));
  }

  @override
  Future<void> create(NewMeetingDraft draft) async {
    final now = _clock();
    final errors = draft.errors(now);
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    final student = _db.byId('students', draft.studentId);
    final ownClass = _db.list('classes').any((c) => c['id'] == draft.classId);
    if (!ownClass || student == null || student['classId'] != draft.classId) {
      throw AppException(message: 'Choose a student from one of your classes.');
    }
    final me = _db.doc('me');
    final staffId = '${me['staffId'] ?? ''}';
    if (staffId.isEmpty) throw AppException(message: 'Your staff profile is still loading. Try again in a moment.');
    final doc = createMeetingDoc(
      draft.copyWith(studentName: '${student['name'] ?? draft.studentName}'),
      id: teacherMeetingId(staffId, now),
      staffId: staffId,
      teacherName: '${me['name'] ?? ''}',
      now: now,
    );
    try {
      _db.add(collection, {...doc, 'updatedAt': now.toIso8601String(), 'updatedBy': staffId});
    } on StateError catch (e) {
      throw AppException(message: e.message);
    }
  }
}
