import 'package:equatable/equatable.dart';
import '../../../utils/helpers/clock.dart';

/// `staff_attendance/{date}_{staffId}` (contract 12.1): one office check-in day.
class StaffDay extends Equatable {
  const StaffDay({required this.staffId, required this.date, this.inTime, this.outTime, this.status = 'Present', this.note = '', this.source = 'app', this.earlyOut = false});
  final String staffId, date, status, note, source;
  final String? inTime, outTime;

  /// Checked out before the role's check-out time (`earlyOut: true`).
  final bool earlyOut;

  static String idFor(String date, String staffId) => '${date}_$staffId';
  String get id => idFor(date, staffId);
  bool get punchedIn => (inTime ?? '').isNotEmpty;
  bool get punchedOut => (outTime ?? '').isNotEmpty;

  factory StaffDay.fromJson(Map<String, dynamic> j) => StaffDay(
    staffId: '${j['staffId'] ?? ''}',
    date: '${j['date'] ?? ''}',
    inTime: _opt(j['in']),
    outTime: _opt(j['out']),
    status: '${j['status'] ?? 'Present'}',
    note: '${j['note'] ?? ''}',
    source: '${j['source'] ?? 'app'}',
    earlyOut: j['earlyOut'] == true,
  );

  @override
  List<Object?> get props => [staffId, date, inTime, outTime, status, note, source, earlyOut];
}

String? _opt(Object? v) => v == null || '$v'.isEmpty ? null : '$v';

/// The writer's stamp of every staff record (STAFF_PORTAL_CONTRACT.md section 3): `teacherId` is the staff id.
Map<String, dynamic> staffStamp(String staffId, String uid) => {'teacherId': staffId, 'updatedAt': nowUtc(), 'updatedBy': uid};

/// Status of a check-in at [time]: Late after [checkInBy] (the role's check-in time, else the leave policy's
/// `checkInBy`, default 08:15), else Present.
String checkInStatus(String time, String checkInBy) => isLate(time, checkInBy) ? 'Late' : 'Present';

/// `staff_attendance/{date}_{staffId}` on the first punch of the day (portal `checkInDoc`, `source: "app"`).
Map<String, dynamic> checkInDoc({required String staffId, required String uid, required String date, required String time, required String checkInBy}) => {
  'id': StaffDay.idFor(date, staffId),
  'staffId': staffId,
  'date': date,
  'in': time,
  'out': null,
  'status': checkInStatus(time, checkInBy),
  'note': '',
  'source': 'app',
  ...staffStamp(staffId, uid),
};

/// The punch-out patch: only `out` changes, so an admin correction of the check-in is kept; `earlyOut: true` when [time]
/// is before the role's check-out time [checkOutBy] ('' = the role has none).
Map<String, dynamic> checkOutPatch({required String staffId, required String uid, required String time, String checkOutBy = ''}) => {
  'out': time,
  if (isEarlyOut(time, checkOutBy)) 'earlyOut': true,
  ...staffStamp(staffId, uid),
};

/// Which punch a regularization corrects (portal `REG_TYPES`).
const kRegularizationTypes = ['Check-in', 'Check-out', 'Both Punches'];

/// `staff_regularizations/{id}` (contract 12.1).
class Regularization extends Equatable {
  const Regularization({
    required this.id,
    required this.date,
    required this.type,
    required this.time,
    required this.reason,
    this.note = '',
    this.status = 'Pending',
    this.at = '',
    this.decisionNote = '',
    this.decidedAt,
  });
  final String id, date, type, time, reason, note, status, at, decisionNote;
  final String? decidedAt;

  bool get isPending => status == 'Pending';

  factory Regularization.fromJson(Map<String, dynamic> j, {String? id}) => Regularization(
    id: id ?? '${j['id'] ?? ''}',
    date: '${j['date'] ?? ''}',
    type: '${j['type'] ?? ''}',
    time: '${j['time'] ?? ''}',
    reason: '${j['reason'] ?? ''}',
    note: '${j['note'] ?? ''}',
    status: '${j['status'] ?? 'Pending'}',
    at: '${j['at'] ?? ''}',
    decisionNote: '${j['decisionNote'] ?? ''}',
    decidedAt: _opt(j['decidedAt']),
  );

  @override
  List<Object?> get props => [id, date, type, time, reason, note, status, at, decisionNote, decidedAt];
}

/// What the regularization form collects.
class RegularizationDraft extends Equatable {
  const RegularizationDraft({required this.date, required this.type, required this.time, required this.reason, this.note = ''});
  final String date, type, time, reason, note;

  /// Portal `validateRegularization`: a past or current day, a known punch, HH:mm and a reason.
  Map<String, String> validate(String today) => {
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date)) 'date': 'Pick the day to correct' else if (date.compareTo(today) > 0) 'date': 'Pick today or an earlier day',
    if (!kRegularizationTypes.contains(type)) 'type': 'Pick which punch to correct',
    if (minutesOf(time) == null || minutesOf(time)! >= 24 * 60) 'time': 'Enter the time as HH:mm (24-hour)',
    if (reason.trim().isEmpty) 'reason': 'Give a reason for the correction',
  };

  @override
  List<Object?> get props => [date, type, time, reason, note];
}

/// `staff_regularizations/{id}`: always Pending, with `at` as the app writes it (an edit keeps the original `at`).
Map<String, dynamic> regularizationDoc({required String id, required RegularizationDraft draft, required String staffId, required String uid, String? at}) => {
  'id': id,
  'staffId': staffId,
  'date': draft.date,
  'type': draft.type,
  'time': draft.time,
  'reason': draft.reason.trim(),
  'note': draft.note.trim(),
  'status': 'Pending',
  'at': at ?? nowUtc(),
  ...staffStamp(staffId, uid),
};

/// Today's day, the month's days and the regularization requests of the signed-in staff member.
class StaffAttendanceMonth extends Equatable {
  const StaffAttendanceMonth({this.today, this.days = const [], this.regularizations = const [], this.checkInBy = '08:15', this.checkOutBy = '', required this.month});
  final StaffDay? today;
  final List<StaffDay> days;
  final List<Regularization> regularizations;

  /// The effective check-in time (role timing, else the policy) and the role's check-out time ('' = none).
  final String checkInBy, checkOutBy, month;

  int count(String status) => days.where((d) => d.status == status).length;
  StaffDay? on(String date) => days.where((d) => d.date == date).firstOrNull;

  @override
  List<Object?> get props => [today, days, regularizations, checkInBy, checkOutBy, month];
}

String newRegularizationId() => 'rg_${Clock.now().microsecondsSinceEpoch.toRadixString(36)}';
