import 'package:equatable/equatable.dart';
import '../../attendance/models/attendance_models.dart';
import '../../documents/models/document_request_models.dart';
import '../../fees/models/fee_models.dart';
import '../../homework/models/homework_models.dart';
import '../../leave/models/leave_models.dart';
import '../../live_classes/models/live_class_models.dart';
import '../../notices/models/notice_models.dart';
import '../../tests/models/test_models.dart';
import '../../timetable/models/timetable_models.dart';
import '../../transport/models/transport_models.dart';

/// Everything the Home screen shows for one child.
class HomeSummary extends Equatable {
  const HomeSummary({
    required this.periods,
    required this.attendanceToday,
    required this.isSchoolDay,
    required this.homeworkDue,
    required this.notices,
    required this.nextLiveClass,
    this.homeworkInReview = const [],
    this.termAttendance = 0,
    this.minimumAttendance = 75,
    this.gateEntry,
    this.bus,
    this.noticesToAck = const [],
    this.feesDue,
    this.liveTests,
    this.docRequests,
    this.leaveDecisions,
    this.pendingLeaves,
  });
  final List<Period> periods;
  final AttendanceRecord? attendanceToday;
  final bool isSchoolDay;

  /// Not handed in and due by tomorrow (overdue included), soonest first.
  final List<Homework> homeworkDue;

  /// Handed in and waiting for the teacher's review, newest due first.
  final List<Homework> homeworkInReview;
  final List<Notice> notices;
  final LiveClass? nextLiveClass;

  /// Term attendance percentage (0..100).
  final double termAttendance, minimumAttendance;
  final GateEntry? gateEntry;
  final BusTrip? bus;

  /// Notices that ask for an acknowledgement and have none yet, newest first.
  final List<Notice> noticesToAck;

  // "Needs your attention" sources from other modules; null until that source has loaded (or when it failed).
  /// Invoices with a balance left, soonest due first.
  final List<Invoice>? feesDue;

  /// Online tests open right now and not yet submitted.
  final List<ChildTest>? liveTests;

  /// Document requests waiting for an upload (new or sent back for a re-upload).
  final List<DocRequest>? docRequests;

  /// Leave requests the class teacher approved or declined recently.
  final List<LeaveRequest>? leaveDecisions;

  /// Leave requests still waiting for the class teacher (More: "1 pending").
  final int? pendingLeaves;

  /// Every attention source has loaded (an empty list then really means "nothing to do").
  bool get attentionReady => feesDue != null && liveTests != null && docRequests != null && leaveDecisions != null;

  /// This summary with the attention sources from the other modules.
  HomeSummary withAttention({
    List<Invoice>? feesDue,
    List<ChildTest>? liveTests,
    List<DocRequest>? docRequests,
    List<LeaveRequest>? leaveDecisions,
    int? pendingLeaves,
  }) => HomeSummary(
    periods: periods,
    attendanceToday: attendanceToday,
    isSchoolDay: isSchoolDay,
    homeworkDue: homeworkDue,
    notices: notices,
    nextLiveClass: nextLiveClass,
    homeworkInReview: homeworkInReview,
    termAttendance: termAttendance,
    minimumAttendance: minimumAttendance,
    gateEntry: gateEntry,
    bus: bus,
    noticesToAck: noticesToAck,
    feesDue: feesDue,
    liveTests: liveTests,
    docRequests: docRequests,
    leaveDecisions: leaveDecisions,
    pendingLeaves: pendingLeaves,
  );

  @override
  List<Object?> get props => [
    periods,
    attendanceToday,
    isSchoolDay,
    homeworkDue,
    homeworkInReview,
    notices,
    nextLiveClass,
    termAttendance,
    minimumAttendance,
    gateEntry,
    bus,
    noticesToAck,
    feesDue,
    liveTests,
    docRequests,
    leaveDecisions,
    pendingLeaves,
  ];
}
