import 'package:school_sync/school_sync.dart';
import '../../../config/app_config.dart';
import 'package:equatable/equatable.dart';
import 'package:intl/intl.dart';

/// Attendance code of one student in one record.
enum AttCode {
  present('P', 'Present'),
  absent('A', 'Absent'),
  late('L', 'Late'),
  excused('E', 'Excused');

  const AttCode(this.code, this.label);
  final String code, label;
  static AttCode of(String? c) => AttCode.values.firstWhere((e) => e.code == c, orElse: () => AttCode.present);
}

/// Period timetable (number -> start/end, 24h).
const Map<int, (String, String)> _demoPeriodTimes = {
  1: ('08:30', '09:15'),
  2: ('09:15', '10:00'),
  3: ('10:15', '11:00'),
  4: ('11:00', '11:45'),
  5: ('13:30', '14:15'),
  6: ('14:15', '15:00'),
  7: ('15:00', '15:45'),
};

/// School-wide default minimum attendance %. Prefer [minimumAttendanceFor] whenever the grade is known;
/// this is for views that span classes of several grades.
double get minimumAttendance => SchoolPolicyRuntime.current.minimumAttendance;
String get attendanceThresholdLabel => SchoolPolicyRuntime.current.thresholdLabel;

/// Minimum attendance % for a grade (`"10"`, `"LKG"`), falling back to the school default.
double minimumAttendanceFor(String? grade) => SchoolPolicyRuntime.current.minimumAttendanceFor(grade);
String attendanceThresholdLabelFor(String? grade) => SchoolPolicyRuntime.current.thresholdLabelFor(grade);
Map<int, (String, String)> get periodTimes => AppConfig.isFirebase
    ? {
        for (final row in SchoolPolicyRuntime.current.slots)
          if (!row.isBreak && !row.isGap) int.parse(row.id.substring(1)): (row.start, row.end),
      }
    : _demoPeriodTimes;

String dkey(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
/// Now on the school clock (the school's time zone in Firebase mode; the device clock locally).
DateTime schoolClockNow() => AppConfig.isFirebase ? SchoolPolicyRuntime.current.schoolTime() : DateTime.now();

DateTime todayDate() {
  final n = AppConfig.isFirebase ? SchoolPolicyRuntime.current.schoolTime() : DateTime.now();
  return DateTime(n.year, n.month, n.day);
}

String fmtKey(String key, [String pattern = 'MMM d, yyyy']) {
  final d = DateTime.tryParse(key);
  return d == null ? key : DateFormat(pattern).format(d);
}

/// '08:15' -> '08:15 AM'
String t12(String? hhmm) {
  if (hhmm == null || hhmm.isEmpty) return '--';
  final p = hhmm.split(':');
  final h = int.parse(p[0]);
  final m = int.parse(p[1]);
  return '${(h % 12 == 0 ? 12 : h % 12).toString().padLeft(2, '0')}:${m.toString().padLeft(2, '0')} ${h >= 12 ? 'PM' : 'AM'}';
}

int mins(String hhmm) {
  final p = hhmm.split(':');
  return int.parse(p[0]) * 60 + int.parse(p[1]);
}

String two(num n) => n.toString().padLeft(2, '0');
String hm(int m) => '${two(m ~/ 60)}:${two(m % 60)}';
String nowHm() {
  final n = AppConfig.isFirebase ? SchoolPolicyRuntime.current.schoolTime() : DateTime.now();
  return '${two(n.hour)}:${two(n.minute)}';
}

String periodRange(int p) => periodTimes.containsKey(p) ? '${t12(periodTimes[p]!.$1)} – ${t12(periodTimes[p]!.$2)}' : 'Timing unavailable';

typedef AttCounts = ({int total, int present, int absent, int late, int excused});

/// One attendance sheet (class + date + period). [marks] only lists non-present students.
class AttendanceRecord extends Equatable {
  const AttendanceRecord({
    required this.id,
    required this.classId,
    required this.date,
    required this.period,
    required this.total,
    this.marks = const {},
    this.submitted = false,
    this.readOnly = false,
    this.updatedAt = '',
  });
  final String id, classId, date, updatedAt;
  final int period, total;
  final Map<String, String> marks;
  final bool submitted, readOnly;

  AttCode codeOf(String studentId) => AttCode.of(marks[studentId]);

  AttCounts get counts {
    var a = 0, l = 0, e = 0;
    for (final v in marks.values) {
      if (v == 'A') a++;
      if (v == 'L') l++;
      if (v == 'E') e++;
    }
    return (total: total, present: total - a - l - e, absent: a, late: l, excused: e);
  }

  /// Present + late, in percent.
  double get rate => total == 0 ? 0 : (counts.present + counts.late) * 100 / total;

  factory AttendanceRecord.fromJson(Map<String, dynamic> j) {
    final m = {for (final e in (j['marks'] as Map? ?? const {}).entries) '${e.key}': '${e.value}'};
    return AttendanceRecord(
      id: j['id'] as String? ?? '',
      classId: j['classId'] as String? ?? '',
      date: j['date'] as String? ?? '',
      period: (j['period'] as num?)?.toInt() ?? 1,
      total: (j['total'] as num?)?.toInt() ?? m.length,
      marks: m,
      submitted: j['submitted'] == true, readOnly: j['readOnly'] == true,
      updatedAt: j['updatedAt'] as String? ?? '',
    );
  }
  Map<String, dynamic> toJson() => {
    'id': id,
    'classId': classId,
    'date': date,
    'period': period,
    'total': total,
    'marks': marks,
    'submitted': submitted, 'readOnly': readOnly,
    'updatedAt': updatedAt,
  };
  AttendanceRecord copyWith({int? total, Map<String, String>? marks, bool? submitted, String? updatedAt}) => AttendanceRecord(
    id: id,
    classId: classId,
    date: date,
    period: period,
    total: total ?? this.total,
    marks: marks ?? this.marks,
    submitted: submitted ?? this.submitted,
    updatedAt: updatedAt ?? this.updatedAt,
  );
  @override
  List<Object?> get props => [id, classId, date, period, total, marks, submitted, readOnly, updatedAt];
}

/// Submitted records of [classId] (the latest one per day), optionally within [from]..[to], oldest first.
List<AttendanceRecord> dailyRecords(Iterable<AttendanceRecord> all, String classId, {String? from, String? to}) {
  final byDay = <String, AttendanceRecord>{};
  for (final r in all) {
    if (r.classId != classId || !r.submitted) continue;
    final date = DateTime.tryParse(r.date);
    if (date == null || (AppConfig.isFirebase && !SchoolPolicyRuntime.current.includes(date))) continue;
    if (from != null && r.date.compareTo(from) < 0) continue;
    if (to != null && r.date.compareTo(to) > 0) continue;
    final cur = byDay[r.date];
    if (cur == null || (r.updatedAt.compareTo(cur.updatedAt) > 0 || r.updatedAt == cur.updatedAt && r.period > cur.period)) {
      byDay[r.date] = r;
    }
  }
  return byDay.values.toList()..sort((a, b) => a.date.compareTo(b.date));
}

/// Submitted records of [classId] whose date the published academic year does not include; `dailyRecords` drops them,
/// so the screens can say why a marked day is missing (the office sets the term dates on the dashboard).
int recordsOutsideYear(Iterable<AttendanceRecord> all, String classId) {
  if (!AppConfig.isFirebase) return 0;
  var n = 0;
  for (final r in all) {
    if (r.classId != classId || !r.submitted) continue;
    final date = DateTime.tryParse(r.date);
    if (date != null && !SchoolPolicyRuntime.current.includes(date)) n++;
  }
  return n;
}

/// Per-student attendance % (present or late) over [records].
double studentRate(List<AttendanceRecord> records, String studentId, {String? admissionDate}) {
  records = records
      .where(
        (r) =>
            r.submitted &&
            (admissionDate == null || admissionDate.isEmpty || r.date.compareTo(admissionDate) >= 0) &&
            (!AppConfig.isFirebase || SchoolPolicyRuntime.current.includes(DateTime.tryParse(r.date) ?? DateTime(1900))),
      )
      .toList();
  if (records.isEmpty) return 0;
  var ok = 0;
  for (final r in records) {
    final c = r.codeOf(studentId);
    if (c == AttCode.present || c == AttCode.late) ok++;
  }
  return ok * 100 / records.length;
}

double averageRate(List<AttendanceRecord> records) =>
    records.isEmpty ? 0 : records.map((r) => r.rate).reduce((a, b) => a + b) / records.length;

/// A period the teacher takes today (Attendance overview).
class ScheduleSlot extends Equatable {
  const ScheduleSlot({required this.id, required this.classId, required this.period});
  final String id, classId;
  final int period;
  factory ScheduleSlot.fromJson(Map<String, dynamic> j) =>
      ScheduleSlot(id: j['id'] as String, classId: j['classId'] as String? ?? '', period: (j['period'] as num?)?.toInt() ?? 1);
  Map<String, dynamic> toJson() => {'id': id, 'classId': classId, 'period': period};
  @override
  List<Object?> get props => [id, classId, period];
}

/// Teacher's own daily punch log. status: Present | Late | Leave | Irregular. [earlyOut]: checked out before the
/// role's check-out time ("Left early").
class StaffLog extends Equatable {
  const StaffLog({required this.id, required this.date, this.inTime, this.outTime, required this.status, this.note = '', this.earlyOut = false});
  final String id, date, status, note;
  final String? inTime, outTime;
  final bool earlyOut;
  factory StaffLog.fromJson(Map<String, dynamic> j) => StaffLog(
    id: j['id'] as String? ?? '',
    date: j['date'] as String? ?? '',
    inTime: j['in'] as String?,
    outTime: j['out'] as String?,
    status: j['status'] as String? ?? 'Present',
    note: j['note'] as String? ?? '',
    earlyOut: j['earlyOut'] == true,
  );
  Map<String, dynamic> toJson() => {'id': id, 'date': date, 'in': inTime, 'out': outTime, 'status': status, 'note': note, if (earlyOut) 'earlyOut': true};
  StaffLog copyWith({String? outTime, bool? earlyOut}) =>
      StaffLog(id: id, date: date, inTime: inTime, outTime: outTime ?? this.outTime, status: status, note: note, earlyOut: earlyOut ?? this.earlyOut);
  @override
  List<Object?> get props => [id, date, inTime, outTime, status, note, earlyOut];
}

/// Built-in check-in cut-off when no role or school timing reaches the app (local demo data).
const kDefaultCheckInBy = '08:30';

/// This person's attendance timing (`att_timing`): the check-in cut-off (their role's, else the school policy's)
/// and the role's check-out time (`''` = none, so no check-out is ever early).
class StaffTiming extends Equatable {
  const StaffTiming({required this.checkIn, this.checkOut = ''});
  final String checkIn, checkOut;
  factory StaffTiming.fromJson(Map<String, dynamic> j, {required String fallbackCheckIn}) {
    final c = '${j['checkIn'] ?? ''}';
    return StaffTiming(checkIn: c.isEmpty ? fallbackCheckIn : c, checkOut: '${j['checkOut'] ?? ''}');
  }
  @override
  List<Object?> get props => [checkIn, checkOut];
}

class Regularization extends Equatable {
  const Regularization({
    this.id = '',
    required this.date,
    required this.type,
    required this.time,
    required this.reason,
    this.note = '',
    this.status = 'Pending',
    this.at = '',
    this.decisionNote = '',
  });
  final String id, date, type, time, reason, note, status, at;

  /// The admin's note when approving / rejecting (read only).
  final String decisionNote;
  factory Regularization.fromJson(Map<String, dynamic> j) => Regularization(
    id: j['id'] as String? ?? '',
    date: j['date'] as String? ?? '',
    type: j['type'] as String? ?? '',
    time: j['time'] as String? ?? '',
    reason: j['reason'] as String? ?? '',
    note: j['note'] as String? ?? '',
    status: j['status'] as String? ?? 'Pending',
    at: j['at'] as String? ?? '',
    decisionNote: j['decisionNote'] as String? ?? '',
  );
  Map<String, dynamic> toJson() => {
    if (id.isNotEmpty) 'id': id,
    'date': date,
    'type': type,
    'time': time,
    'reason': reason,
    'note': note,
    'status': status,
    'at': at,
    if (decisionNote.isNotEmpty) 'decisionNote': decisionNote,
  };
  @override
  List<Object?> get props => [id, date, type, time, reason, note, status, at, decisionNote];
}

/// A message/call to a parent about attendance.
class ParentNotice extends Equatable {
  const ParentNotice({
    this.id = '',
    required this.studentId,
    required this.classId,
    required this.channels,
    required this.message,
    this.template,
    this.auto = false,
    this.ack = false,
    this.ackRequested = false,
    this.at = '',
  });
  final String id, studentId, classId, message, at;
  final String? template;
  final List<String> channels;
  final bool auto, ack, ackRequested;
  factory ParentNotice.fromJson(Map<String, dynamic> j) => ParentNotice(
    id: j['id'] as String? ?? '',
    studentId: j['studentId'] as String? ?? '',
    classId: j['classId'] as String? ?? '',
    channels: [for (final c in j['channels'] as List? ?? const []) '$c'],
    message: j['message'] as String? ?? '',
    template: j['template'] as String?,
    auto: j['auto'] == true,
    ack: j['ack'] == true,
    ackRequested: j['ackRequested'] == true,
    at: j['at'] as String? ?? '',
  );
  Map<String, dynamic> toJson() => {
    if (id.isNotEmpty) 'id': id,
    'studentId': studentId,
    'classId': classId,
    'channels': channels,
    'message': message,
    'template': ?template,
    'auto': auto,
    'ack': ack,
    'ackRequested': ackRequested,
    'at': at,
  };
  @override
  List<Object?> get props => [id, studentId, classId, channels, message, template, auto, ack, ackRequested, at];
}

class SlipFile extends Equatable {
  const SlipFile({required this.name, required this.meta});
  final String name, meta;
  factory SlipFile.fromJson(Map<String, dynamic> j) => SlipFile(name: j['name'] as String? ?? '', meta: j['meta'] as String? ?? '');
  Map<String, dynamic> toJson() => {'name': name, 'meta': meta};
  @override
  List<Object?> get props => [name, meta];
}

/// Student leave slip sent by a parent. status: Pending | Approved | Rejected | Clarify.
class LeaveSlip extends Equatable {
  const LeaveSlip({
    required this.id,
    required this.studentId,
    required this.type,
    required this.from,
    required this.to,
    required this.reason,
    this.parent = '',
    this.note = '',
    this.files = const [],
    this.status = 'Pending',
    this.decisionNote,
    this.decidedAt,
    this.classId = '',
    this.name = '',
    this.roll = 0,
    this.cat = '',
    this.appliedOn = '',
    this.attachment = const {},
  });
  final String id, studentId, type, from, to, reason, parent, note, status;
  final List<SlipFile> files;
  final String? decisionNote, decidedAt;

  /// From the shared `student_leaves` doc (empty / 0 in older local rows): the class, the student's name and roll,
  /// the category (leave / medical / duty) and when the parent applied.
  final String classId, name, cat, appliedOn;
  final int roll;

  /// The parent's upload `{name, url, path, type, size}` (empty when none).
  final Map<String, dynamic> attachment;

  bool get decided => status == 'Approved' || status == 'Rejected';
  bool covers(String date) => from.compareTo(date) <= 0 && to.compareTo(date) >= 0;

  /// Calendar days from [from] to [to], inclusive (1 when the dates are missing).
  int get days {
    final f = DateTime.tryParse(from), t = DateTime.tryParse(to.isEmpty ? from : to);
    return f == null || t == null ? 1 : t.difference(f).inDays.abs() + 1;
  }

  static Map<String, dynamic> _attachmentOf(Map<String, dynamic> j) {
    final a = j['attachment'] ?? (j['attachments'] is List && (j['attachments'] as List).isNotEmpty ? (j['attachments'] as List).first : null);
    if (a is Map) return Map<String, dynamic>.from(a);
    final name = '${a ?? j['attachmentName'] ?? ''}';
    return name.isEmpty ? const {} : {'name': name};
  }

  factory LeaveSlip.fromJson(Map<String, dynamic> j) => LeaveSlip(
    classId: '${j['classId'] ?? ''}',
    name: '${j['name'] ?? ''}',
    roll: (j['roll'] as num?)?.toInt() ?? int.tryParse('${j['roll'] ?? ''}') ?? 0,
    cat: '${j['cat'] ?? ''}',
    appliedOn: '${j['appliedOn'] ?? j['createdAt'] ?? ''}',
    attachment: _attachmentOf(j),
    id: j['id'] as String,
    studentId: j['studentId'] as String? ?? '',
    type: j['type'] as String? ?? '',
    from: j['from'] as String? ?? '',
    to: j['to'] as String? ?? '',
    reason: j['reason'] as String? ?? '',
    parent: j['parent'] as String? ?? '',
    note: j['note'] as String? ?? '',
    files: [for (final f in j['files'] as List? ?? const []) SlipFile.fromJson(Map<String, dynamic>.from(f as Map))],
    status: j['status'] as String? ?? 'Pending',
    decisionNote: j['decisionNote'] as String?,
    decidedAt: j['decidedAt'] as String?,
  );
  Map<String, dynamic> toJson() => {
    'id': id,
    'studentId': studentId,
    'type': type,
    'from': from,
    'to': to,
    'reason': reason,
    'parent': parent,
    'note': note,
    'files': [for (final f in files) f.toJson()],
    'status': status,
    'decisionNote': ?decisionNote,
    'decidedAt': ?decidedAt,
    if (classId.isNotEmpty) 'classId': classId,
    if (name.isNotEmpty) 'name': name,
    if (roll != 0) 'roll': roll,
    if (cat.isNotEmpty) 'cat': cat,
    if (appliedOn.isNotEmpty) 'appliedOn': appliedOn,
    if (attachment.isNotEmpty) 'attachment': attachment,
  };
  @override
  List<Object?> get props => [
    id, studentId, type, from, to, reason, parent, note, files, status, decisionNote, decidedAt, //
    classId, name, roll, cat, appliedOn, attachment,
  ];
}

/// Medical slip uploaded by a parent. status: Pending | Approved | Rejected.
class MedicalSlip extends Equatable {
  const MedicalSlip({
    required this.id,
    required this.studentId,
    required this.title,
    required this.clinic,
    required this.from,
    required this.to,
    required this.days,
    this.file = '',
    this.fileUrl = '',
    this.filePath = '',
    this.fileType = '',
    this.uploader = '',
    this.uploadedAt = '',
    this.status = 'Pending',
    this.by = '',
    this.reason,
    this.excusedMarks,
  });
  final String id, studentId, title, clinic, from, to, file, uploader, uploadedAt, status, by;

  /// The uploaded slip (download URL, Storage path, MIME type); empty for a request that carries only a file name.
  final String fileUrl, filePath, fileType;
  final int days;
  final String? reason;

  /// Register entries the server marked Excused for this approved leave (functions/leaveExcuse.js); null until then.
  final int? excusedMarks;
  bool get hasFile => fileUrl.startsWith('http');
  bool covers(String date) => from.compareTo(date) <= 0 && to.compareTo(date) >= 0;
  factory MedicalSlip.fromJson(Map<String, dynamic> j) => MedicalSlip(
    id: j['id'] as String,
    studentId: j['studentId'] as String? ?? '',
    title: j['title'] as String? ?? '',
    clinic: j['clinic'] as String? ?? '',
    from: j['from'] as String? ?? '',
    to: j['to'] as String? ?? '',
    days: (j['days'] as num?)?.toInt() ?? 1,
    file: j['file'] as String? ?? '',
    fileUrl: j['fileUrl'] as String? ?? '',
    filePath: j['filePath'] as String? ?? '',
    fileType: j['fileType'] as String? ?? '',
    uploader: j['uploader'] as String? ?? '',
    uploadedAt: j['uploadedAt'] as String? ?? '',
    status: j['status'] as String? ?? 'Pending',
    by: j['by'] as String? ?? '',
    reason: j['reason'] as String?,
    excusedMarks: (j['excusedMarks'] as num?)?.toInt(),
  );
  Map<String, dynamic> toJson() => {
    'id': id,
    'studentId': studentId,
    'title': title,
    'clinic': clinic,
    'from': from,
    'to': to,
    'days': days,
    'file': file,
    'fileUrl': fileUrl,
    'filePath': filePath,
    'fileType': fileType,
    'uploader': uploader,
    'uploadedAt': uploadedAt,
    'status': status,
    'by': by,
    'reason': ?reason,
    'excusedMarks': ?excusedMarks,
  };
  @override
  List<Object?> get props => [id, studentId, title, from, to, days, file, fileUrl, status, by, reason, excusedMarks];
}
