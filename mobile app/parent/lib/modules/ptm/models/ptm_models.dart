import 'package:equatable/equatable.dart';
import '../../../constants/app_constants.dart';
import '../../teachers/models/teacher_models.dart';

/// How the meeting happens. [wire] is the value stored in `ptm_requests.mode` (data contract §13.7a).
enum MeetingMode {
  inPerson('In-Person', 'In person'),
  virtual('Virtual', 'Online (Google Meet)');

  const MeetingMode(this.wire, this.label);
  final String wire;

  /// What the parent sees.
  final String label;

  static MeetingMode fromWire(Object? v) => v == 'Virtual' ? MeetingMode.virtual : MeetingMode.inPerson;
}

/// `ptm_requests.status` (data contract §13.7a).
enum MeetingStatus {
  requested('Requested'),
  scheduled('Scheduled'),
  declined('Declined'),
  cancelled('Cancelled'),
  completed('Completed');

  const MeetingStatus(this.wire);
  final String wire;

  static MeetingStatus fromWire(Object? v) =>
      MeetingStatus.values.where((s) => s.wire == '$v').firstOrNull ?? MeetingStatus.requested;
}

/// Where a meeting is listed on the Meetings screen.
enum MeetingSection { requests, upcoming, past }

/// A parent-teacher meeting request of one child (`ptm_requests/{id}`). The parent asks; the teacher sets the time
/// and a room (in person) or a Google Meet link (online), declines, cancels or completes it.
class Meeting extends Equatable {
  const Meeting({
    required this.id,
    required this.childId,
    required this.teacherId,
    required this.teacherName,
    required this.requestedAt,
    this.teacherRole = '',
    this.title = 'Parent-Teacher Meeting',
    this.agenda = '',
    this.preferred,
    this.mode = MeetingMode.inPerson,
    this.status = MeetingStatus.requested,
    this.start,
    this.mins,
    this.room,
    this.link,
    this.note,
    this.declineReason,
    this.cancelledBy,
    this.cancelReason,
    this.minutes,
    this.joinedAt,
    this.updatedAt,
  });

  final String id, childId, teacherId, teacherName, teacherRole, title, agenda;

  /// The parent's free-text preferred days / times.
  final String? preferred;

  /// The parent's preference while requested; what the teacher set once scheduled.
  final MeetingMode mode;
  final MeetingStatus status;
  final DateTime requestedAt;

  /// Set by the teacher when scheduling.
  final DateTime? start;
  final int? mins;
  final String? room, link;

  /// Teacher's note to the parent (scheduling).
  final String? note;
  final String? declineReason;

  /// "parent" or "teacher".
  final String? cancelledBy;
  final String? cancelReason;

  /// Notes the teacher shared after the meeting.
  final String? minutes;
  final DateTime? joinedAt;
  final DateTime? updatedAt;

  DateTime? get end => start?.add(Duration(minutes: mins ?? 0));

  bool get isVirtual => mode == MeetingMode.virtual;
  bool get cancelledByParent => cancelledBy == 'parent';

  /// A scheduled meeting whose `startMs + mins` has passed counts as past.
  bool hasEnded(DateTime now) => status == MeetingStatus.scheduled && (end == null || !end!.isAfter(now));

  MeetingSection sectionAt(DateTime now) => switch (status) {
    MeetingStatus.requested => MeetingSection.requests,
    MeetingStatus.scheduled when !hasEnded(now) => MeetingSection.upcoming,
    _ => MeetingSection.past,
  };

  /// The parent may cancel an open request or a meeting that has not ended yet.
  bool canCancelAt(DateTime now) => sectionAt(now) != MeetingSection.past;

  /// Same rule as live classes: Join opens 10 minutes before the start and closes at the end.
  bool canJoinAt(DateTime now) =>
      isVirtual &&
      link != null &&
      status == MeetingStatus.scheduled &&
      start != null &&
      !now.isBefore(start!.subtract(AppConstants.joinLeadTime)) &&
      now.isBefore(end!);

  /// The time a card is dated and sorted by: the meeting time, else when it was last changed or requested.
  DateTime get when => start ?? updatedAt ?? requestedAt;

  Meeting copyWith({MeetingStatus? status, String? cancelledBy, DateTime? joinedAt, DateTime? updatedAt}) => Meeting(
    id: id,
    childId: childId,
    teacherId: teacherId,
    teacherName: teacherName,
    teacherRole: teacherRole,
    title: title,
    agenda: agenda,
    preferred: preferred,
    mode: mode,
    status: status ?? this.status,
    requestedAt: requestedAt,
    start: start,
    mins: mins,
    room: room,
    link: link,
    note: note,
    declineReason: declineReason,
    cancelledBy: cancelledBy ?? this.cancelledBy,
    cancelReason: cancelReason,
    minutes: minutes,
    joinedAt: joinedAt ?? this.joinedAt,
    updatedAt: updatedAt ?? this.updatedAt,
  );

  @override
  List<Object?> get props => [
    id,
    childId,
    teacherId,
    teacherName,
    teacherRole,
    title,
    agenda,
    preferred,
    mode,
    status,
    requestedAt,
    start,
    mins,
    room,
    link,
    note,
    declineReason,
    cancelledBy,
    cancelReason,
    minutes,
    joinedAt,
    updatedAt,
  ];
}

/// Everything the Meetings screen needs for one child: the meetings and the teachers a request can go to.
class PtmData extends Equatable {
  const PtmData({required this.meetings, required this.teachers});
  final List<Meeting> meetings;
  final List<Teacher> teachers;

  List<Meeting> _in(MeetingSection s, DateTime now) => meetings.where((m) => m.sectionAt(now) == s).toList();

  /// Waiting for the teacher, newest first.
  List<Meeting> requests(DateTime now) =>
      _in(MeetingSection.requests, now)..sort((a, b) => b.requestedAt.compareTo(a.requestedAt));

  /// Scheduled and not ended, soonest first.
  List<Meeting> upcoming(DateTime now) => _in(MeetingSection.upcoming, now)..sort((a, b) => a.when.compareTo(b.when));

  /// Completed, declined, cancelled and ended meetings, newest first.
  List<Meeting> past(DateTime now) => _in(MeetingSection.past, now)..sort((a, b) => b.when.compareTo(a.when));

  Teacher? teacher(String id) => teachers.where((t) => t.id == id).firstOrNull;

  @override
  List<Object?> get props => [meetings, teachers];
}

/// Card title of a meeting with [teacher]: "Mathematics Progress Discussion", or the generic title for the class
/// teacher (or an unknown teacher).
String meetingTitle(Teacher? teacher) {
  final subject = teacher?.subject ?? '';
  return teacher == null || teacher.isClassTeacher || subject.isEmpty || subject == 'Class Teacher'
      ? 'Parent-Teacher Meeting'
      : '$subject Progress Discussion';
}

/// "Mathematics • Class Teacher" / "Physics".
String teacherRoleOf(Teacher? teacher) =>
    teacher == null ? '' : (teacher.isClassTeacher ? '${teacher.subject} • Class Teacher' : teacher.subject);
