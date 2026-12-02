import 'package:equatable/equatable.dart';
import 'package:intl/intl.dart';
import '../../../utils/services/firebase/store_adapters.dart' show classLabelOf;
import 'live_class_rules.dart' show normalizeMeetLink;

/// Parent meeting requests (`ptm_requests`, data contract §13.7a): a parent asks one of the child's teachers for a
/// meeting; the teacher schedules / reschedules it (a room in person, a Google Meet link online), declines it, cancels
/// it or marks it done. Pure Dart so the rules below are easy to test.

/// `ptm_requests.status`.
abstract final class MeetingRequestStatus {
  static const requested = 'Requested', scheduled = 'Scheduled', declined = 'Declined';
  static const cancelled = 'Cancelled', completed = 'Completed';
}

/// `ptm_requests.mode`.
abstract final class MeetingMode {
  static const inPerson = 'In-Person', virtual = 'Virtual';

  /// What the teacher reads: "In person" / "Online".
  static String label(String mode) => mode == virtual ? 'Online' : 'In person';
}

/// Where a request shows on the Meetings screen.
enum MeetingSection { requests, upcoming, past }

/// Limits of the rules (contract §13.7a).
const kMeetingDurations = [15, 20, 30, 45, 60];
const kMeetMinMins = 5, kMeetMaxMins = 120;
const kRoomMax = 120, kLinkMax = 500, kNoteMax = 500, kReasonMax = 500, kMinutesMax = 2000, kAgendaMax = 1000;
const kMeetPrefix = 'https://meet.google.com/';
const kMeetNew = 'https://meet.google.com/new';

/// One request addressed to the signed-in teacher.
class MeetingRequest extends Equatable {
  const MeetingRequest({
    required this.id,
    this.studentId = '',
    this.classId = '',
    this.studentName = '',
    this.teacherId = '',
    this.parentName = '',
    this.mode = MeetingMode.inPerson,
    this.agenda = '',
    this.preferred = '',
    this.status = MeetingRequestStatus.requested,
    this.requestedAt,
    this.startAt,
    this.mins = 0,
    this.room = '',
    this.link = '',
    this.note = '',
    this.declineReason = '',
    this.cancelledBy = '',
    this.cancelReason = '',
    this.minutes = '',
  });

  final String id, studentId, classId, studentName, teacherId, parentName, mode, agenda, preferred, status;
  final String room, link, note, declineReason, cancelledBy, cancelReason, minutes;
  final DateTime? requestedAt, startAt;
  final int mins;

  factory MeetingRequest.fromJson(Map<String, dynamic> j) {
    String s(String k) => '${j[k] ?? ''}';
    final ms = (j['startMs'] as num?)?.toInt();
    return MeetingRequest(
      id: s('id'),
      studentId: s('studentId'),
      classId: s('classId'),
      studentName: s('studentName'),
      teacherId: s('teacherId'),
      parentName: s('parentName'),
      mode: s('mode') == MeetingMode.virtual ? MeetingMode.virtual : MeetingMode.inPerson,
      agenda: s('agenda'),
      preferred: s('preferred'),
      status: s('status').isEmpty ? MeetingRequestStatus.requested : s('status'),
      requestedAt: DateTime.tryParse(s('requestedAt'))?.toLocal(),
      startAt: ms != null && ms > 0
          ? DateTime.fromMillisecondsSinceEpoch(ms)
          : DateTime.tryParse(s('start'))?.toLocal(),
      mins: (j['mins'] as num?)?.toInt() ?? 0,
      room: s('room'),
      link: s('link'),
      note: s('note'),
      declineReason: s('declineReason'),
      cancelledBy: s('cancelledBy'),
      cancelReason: s('cancelReason'),
      minutes: s('minutes'),
    );
  }

  bool get isVirtual => mode == MeetingMode.virtual;
  bool get isRequested => status == MeetingRequestStatus.requested;
  bool get isScheduled => status == MeetingRequestStatus.scheduled;
  DateTime? get endAt => startAt?.add(Duration(minutes: mins));

  /// "10-B" of the request's class.
  String get classLabel => classId.isEmpty ? '' : classLabelOf(classId);

  /// A Scheduled meeting whose start + length has passed counts as past (contract §13.7a).
  bool endedAt(DateTime now) => isScheduled && (endAt == null || !endAt!.isAfter(now));

  MeetingSection sectionAt(DateTime now) => switch (status) {
    MeetingRequestStatus.requested => MeetingSection.requests,
    MeetingRequestStatus.scheduled when !endedAt(now) => MeetingSection.upcoming,
    _ => MeetingSection.past,
  };

  @override
  List<Object?> get props => [
    id,
    studentId,
    classId,
    studentName,
    teacherId,
    parentName,
    mode,
    agenda,
    preferred,
    status,
    requestedAt,
    startAt, //
    mins, room, link, note, declineReason, cancelledBy, cancelReason, minutes,
  ];
}

/// What the teacher filled in on the Schedule sheet. [date] is `yyyy-MM-dd`, [time] `HH:mm`, both device-local.
class ScheduleDraft extends Equatable {
  const ScheduleDraft({
    required this.mode,
    required this.date,
    required this.time,
    this.mins = 20,
    this.room = '',
    this.link = '',
    this.note = '',
  });

  final String mode, date, time, room, link, note;
  final int mins;

  bool get isVirtual => mode == MeetingMode.virtual;

  /// The local start time, or null when the date / time are malformed.
  DateTime? get start {
    if (!RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(date) || !RegExp(r'^\d{2}:\d{2}$').hasMatch(time)) return null;
    return DateTime.tryParse('${date}T$time:00');
  }

  /// A Scheduled request starts from its current time and place; a new one from the parent's mode, tomorrow 15:00, 20 min.
  factory ScheduleDraft.of(MeetingRequest r, DateTime now) {
    final s = r.startAt;
    if (r.isScheduled && s != null) {
      return ScheduleDraft(
        mode: r.mode,
        date: DateFormat('yyyy-MM-dd').format(s),
        time: DateFormat('HH:mm').format(s),
        mins: r.mins > 0 ? r.mins : 20,
        room: r.room,
        link: r.link,
        note: r.note,
      );
    }
    return ScheduleDraft(
      mode: r.mode,
      date: DateFormat('yyyy-MM-dd').format(now.add(const Duration(days: 1))),
      time: '15:00',
    );
  }

  ScheduleDraft copyWith({
    String? mode,
    String? date,
    String? time,
    int? mins,
    String? room,
    String? link,
    String? note,
  }) => ScheduleDraft(
    mode: mode ?? this.mode,
    date: date ?? this.date,
    time: time ?? this.time,
    mins: mins ?? this.mins,
    room: room ?? this.room,
    link: link ?? this.link,
    note: note ?? this.note,
  );

  /// Inline errors by field (`time`, `mins`, `room`, `link`, `note`); empty when the draft can be saved.
  Map<String, String> errors(DateTime now) => {
    if (start == null)
      'time': 'Choose a date and time'
    else if (!start!.isAfter(now))
      'time': 'Choose a time in the future',
    if (mins < kMeetMinMins || mins > kMeetMaxMins) 'mins': 'Use $kMeetMinMins–$kMeetMaxMins minutes',
    if (!isVirtual && roomError(room) != null) 'room': roomError(room)!,
    if (isVirtual && meetLinkError(link) != null) 'link': meetLinkError(link)!,
    if (note.trim().length > kNoteMax) 'note': 'At most $kNoteMax characters',
  };

  @override
  List<Object?> get props => [mode, date, time, mins, room, link, note];
}

/// Null when [input] is a Google Meet link the rules accept (`https://meet.google.com/…`, ≤ 500 characters).
String? meetLinkError(String? input) {
  final s = (input ?? '').trim();
  if (s.isEmpty) return 'Paste the Google Meet link';
  final link = normalizeMeetLink(s);
  if (link == null || !link.startsWith(kMeetPrefix) || link.length > kLinkMax) {
    return 'Use a Google Meet link like https://meet.google.com/abc-defg-hij';
  }
  return null;
}

/// Null when the in-person place is fine (required, ≤ 120 characters).
String? roomError(String? input) {
  final s = (input ?? '').trim();
  if (s.isEmpty) return 'Enter where the parent should come';
  if (s.length > kRoomMax) return 'At most $kRoomMax characters';
  return null;
}

/// Null when a decline / cancel reason is fine (required, ≤ 500 characters: the parent sees it).
String? reasonError(String? input, {String empty = 'Tell the parent why'}) {
  final s = (input ?? '').trim();
  if (s.isEmpty) return empty;
  if (s.length > kReasonMax) return 'At most $kReasonMax characters';
  return null;
}

/// Null when the optional meeting notes fit (≤ 2000 characters).
String? minutesError(String? input) =>
    (input ?? '').trim().length > kMinutesMax ? 'At most $kMinutesMax characters' : null;

// ---- the ptm_requests patches (the store adds updatedAt / updatedBy) ---------------------------------------------

/// Schedule / reschedule: both `room` and `link` are always written, the unused one empty.
Map<String, dynamic> schedulePatch(ScheduleDraft d, DateTime now) {
  final start = d.start!;
  return {
    'status': MeetingRequestStatus.scheduled,
    'mode': d.isVirtual ? MeetingMode.virtual : MeetingMode.inPerson,
    'start': start.toUtc().toIso8601String(),
    'startMs': start.millisecondsSinceEpoch,
    'mins': d.mins,
    'room': d.isVirtual ? '' : d.room.trim(),
    'link': d.isVirtual ? (normalizeMeetLink(d.link) ?? d.link.trim()) : '',
    'note': d.note.trim(),
    'scheduledAt': now.toUtc().toIso8601String(),
  };
}

Map<String, dynamic> declinePatch(String reason, DateTime now) => {
  'status': MeetingRequestStatus.declined,
  'declineReason': reason.trim(),
  'declinedAt': now.toUtc().toIso8601String(),
};

Map<String, dynamic> cancelPatch(String reason, DateTime now) => {
  'status': MeetingRequestStatus.cancelled,
  'cancelledBy': 'teacher',
  'cancelReason': reason.trim(),
  'cancelledAt': now.toUtc().toIso8601String(),
};

/// Mark done: the notes for the parent are optional (left out when empty).
Map<String, dynamic> completePatch(String minutes, DateTime now) => {
  'status': MeetingRequestStatus.completed,
  if (minutes.trim().isNotEmpty) 'minutes': minutes.trim(),
  'completedAt': now.toUtc().toIso8601String(),
};

// ---- labels -----------------------------------------------------------------------------------------------------

/// "Thu 4 Dec, 4:30 PM".
String meetingWhen(DateTime d) => DateFormat('EEE d MMM, h:mm a').format(d);

/// "4:30 – 4:50 PM".
String meetingSpan(DateTime start, int mins) {
  final end = start.add(Duration(minutes: mins));
  final sameHalf = (start.hour < 12) == (end.hour < 12);
  return '${DateFormat(sameHalf ? 'h:mm' : 'h:mm a').format(start)} – ${DateFormat('h:mm a').format(end)}';
}

/// "Just now", "5 min ago", "3 h ago", "Yesterday", "4 days ago", else "12 Nov".
String agoLabel(DateTime? d, DateTime now) {
  if (d == null) return '';
  final diff = now.difference(d);
  if (diff.inMinutes < 1) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
  if (diff.inHours < 24) return '${diff.inHours} h ago';
  if (diff.inDays == 1) return 'Yesterday';
  if (diff.inDays < 7) return '${diff.inDays} days ago';
  return DateFormat('d MMM').format(d);
}

// ---- a meeting the teacher sets up herself (no parent request) ----------------------------------------------------

/// What the teacher filled in on "Schedule meeting" (the Meetings FAB): a student of one of her classes, the topic and
/// the time and place. Saved as a `ptm_requests` doc created already Scheduled (`requestedBy: "teacher"`).
class NewMeetingDraft extends Equatable {
  const NewMeetingDraft({
    this.classId = '',
    this.studentId = '',
    this.studentName = '',
    this.agenda = '',
    required this.schedule,
  });

  final String classId, studentId, studentName, agenda;
  final ScheduleDraft schedule;

  /// Inline errors by field: `student`, `agenda`, then the schedule's (`time`, `mins`, `room`, `link`, `note`).
  Map<String, String> errors(DateTime now) => {
    if (classId.isEmpty || studentId.isEmpty) 'student': 'Choose the student',
    if (agendaError(agenda) != null) 'agenda': agendaError(agenda)!,
    ...schedule.errors(now),
  };

  NewMeetingDraft copyWith({
    String? classId,
    String? studentId,
    String? studentName,
    String? agenda,
    ScheduleDraft? schedule,
  }) => NewMeetingDraft(
    classId: classId ?? this.classId,
    studentId: studentId ?? this.studentId,
    studentName: studentName ?? this.studentName,
    agenda: agenda ?? this.agenda,
    schedule: schedule ?? this.schedule,
  );

  @override
  List<Object?> get props => [classId, studentId, studentName, agenda, schedule];
}

/// Null when the meeting topic is fine (required, ≤ 1000 characters).
String? agendaError(String? input) {
  final s = (input ?? '').trim();
  if (s.isEmpty) return 'Enter what the meeting is about';
  if (s.length > kAgendaMax) return 'At most $kAgendaMax characters';
  return null;
}

/// Id of a teacher-created request: `ptr_{staffId}_{epochMs}` (contract §13.7a).
String teacherMeetingId(String staffId, DateTime now) => 'ptr_${staffId}_${now.millisecondsSinceEpoch}';

/// The full `ptm_requests` doc of a teacher-created meeting (the store adds `updatedAt` / `updatedBy`). No parent is
/// attached (`parentUid` and `parentName` are empty): the server notifies the student's guardians.
Map<String, dynamic> createMeetingDoc(
  NewMeetingDraft d, {
  required String id,
  required String staffId,
  required String teacherName,
  required DateTime now,
}) {
  final at = now.toUtc().toIso8601String();
  final schedule = schedulePatch(d.schedule, now)..remove('scheduledAt');
  return {
    'id': id,
    'studentId': d.studentId,
    'classId': d.classId,
    'studentName': d.studentName,
    'teacherId': staffId,
    'teacher': teacherName,
    'parentUid': '',
    'parentName': '',
    'agenda': d.agenda.trim(),
    ...schedule,
    'requestedBy': 'teacher',
    'requestedAt': at,
    'scheduledAt': at,
  };
}
