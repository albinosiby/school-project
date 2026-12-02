import 'dart:async';
import 'package:school_sync/school_sync.dart';
import '../../documents/models/document_request_models.dart';
import '../../documents/repositories/document_request_repository_interface.dart';
import '../../fees/models/fee_models.dart';
import '../../fees/repositories/fee_repository_interface.dart';
import '../../leave/models/leave_models.dart';
import '../../leave/repositories/leave_repository_interface.dart';
import '../../tests/models/test_models.dart';
import '../../tests/repositories/test_repository_interface.dart';
import '../../attendance/models/attendance_models.dart';
import '../../timetable/models/timetable_models.dart';
import '../../homework/models/homework_models.dart';
import '../../notices/models/notice_models.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/cache_service.dart';
import '../../attendance/repositories/attendance_repository_interface.dart';
import '../../homework/repositories/homework_repository_interface.dart';
import '../../live_classes/models/live_class_models.dart';
import '../../live_classes/repositories/live_class_repository_interface.dart';
import '../../notices/repositories/notice_repository_interface.dart';
import '../../timetable/repositories/timetable_repository_interface.dart';
import '../../transport/models/transport_models.dart';
import '../../transport/repositories/transport_repository_interface.dart';
import '../models/home_models.dart';
import 'home_repository_interface.dart';

/// Backend-agnostic: composes the other repository interfaces (incl. transport) into the Home summary
/// (each source is itself cache-first, so `.first` returns instantly when cached). The optional fees, tests,
/// document-request and leave repositories feed "Needs your attention"; they never hold back the rest of Home.
class HomeRepository implements IHomeRepository {
  HomeRepository({
    required CacheService cache,
    required ITimetableRepository timetable,
    required IAttendanceRepository attendance,
    required IHomeworkRepository homework,
    required INoticeRepository notices,
    required ILiveClassRepository liveClasses,
    required ITransportRepository transport,
    IFeeRepository? fees,
    ITestRepository? tests,
    IDocumentRequestRepository? documents,
    ILeaveRepository? leave,
    DateTime Function()? clock,
  }) : _cache = cache, // ignore: prefer_initializing_formals
       _timetable = timetable, // ignore: prefer_initializing_formals
       _attendance = attendance, // ignore: prefer_initializing_formals
       _homework = homework, // ignore: prefer_initializing_formals
       _notices = notices, // ignore: prefer_initializing_formals
       _live = liveClasses,
       _transport = transport, // ignore: prefer_initializing_formals
       _fees = fees, // ignore: prefer_initializing_formals
       _tests = tests, // ignore: prefer_initializing_formals
       _documents = documents, // ignore: prefer_initializing_formals
       _leave = leave, // ignore: prefer_initializing_formals
       _clock = clock ?? DateTime.now;

  final CacheService _cache;
  final ITimetableRepository _timetable;
  final IAttendanceRepository _attendance;
  final IHomeworkRepository _homework;
  final INoticeRepository _notices;
  final ILiveClassRepository _live;
  final ITransportRepository _transport;
  final IFeeRepository? _fees;
  final ITestRepository? _tests;
  final IDocumentRequestRepository? _documents;
  final ILeaveRepository? _leave;
  final DateTime Function() _clock;

  @override
  Stream<HomeSummary> watchToday(String childId) async* {
    final key = 'home:$childId';
    final generation = _cache.generation;
    final cached = _cache.read<HomeSummary>(key);
    if (cached != null) yield cached;
    final base = combineSchoolStreams<Object?>([
      _timetable.watchWeek(childId),
      _attendance.watchAttendance(childId),
      _homework.watchHomework(childId),
      _notices.watchNotices(childId),
      _live.watchLiveClasses(childId),
      _optionalBus(childId),
    ]).asyncMap(
      (all) => _build(
        childId,
        all[0] as TimetableWeek,
        all[1] as AttendanceData,
        all[2] as List<Homework>,
        all[3] as List<Notice>,
        all[4] as List<LiveClass>,
        all[5] as BusTrip?,
      ),
    );
    // attention sources start as "not loaded" so they never delay Home; the base is built once per change of its
    // own sources (its gate-entry lookup is not repeated when only fees or tests change)
    final attention = combineSchoolStreams<Object?>([
      _soft(_fees?.watchFees(childId)),
      _soft(_tests?.watchTests(childId)),
      _soft(_documents?.watchRequests(childId)),
      _soft(_leave?.watchLeaves(childId)),
    ]);
    // until a source reloads, keep what the cached summary had for it (no "loading" flash on reopen)
    var last = cached;
    yield* combineSchoolStreams<Object?>([base, attention]).map((all) {
      final now = _clock();
      final a = all[1] as List<Object?>;
      final fees = a[0] as FeesData?, tests = a[1] as List<ChildTest>?;
      final docs = a[2] as List<DocRequest>?, leaves = a[3] as List<LeaveRequest>?;
      final summary = (all[0] as HomeSummary).withAttention(
        feesDue: fees == null ? (_fees == null ? const [] : last?.feesDue) : feesNeedingAttention(fees, now),
        liveTests: tests == null
            ? (_tests == null ? const [] : last?.liveTests)
            : tests.where((t) => t.phaseAt(now) == TestPhase.open).toList(),
        docRequests: docs == null
            ? (_documents == null ? const [] : last?.docRequests)
            : docs.where((d) => d.status == DocRequestStatus.pending || d.status == DocRequestStatus.reupload).toList(),
        leaveDecisions: leaves == null ? (_leave == null ? const [] : last?.leaveDecisions) : recentLeaveDecisions(leaves, now),
        pendingLeaves: leaves == null
            ? (_leave == null ? 0 : last?.pendingLeaves)
            : leaves.where((l) => l.status == LeaveStatus.pending).length,
      );
      last = summary;
      if (_cache.generation == generation) _cache.write(key, summary);
      return summary;
    });
  }

  /// An optional source: "not loaded" (null) first, then its values; errors are ignored (the last value stays).
  /// A controller rather than `async*`: cancelling an `async*` body parked in `await for` never completes.
  static Stream<T?> _soft<T>(Stream<T>? source) {
    if (source == null) return Stream<T?>.value(null);
    StreamSubscription<T>? sub;
    late final StreamController<T?> out;
    out = StreamController<T?>(
      onListen: () {
        out.add(null);
        sub = source.listen(out.add, onError: (Object _) {/* Optional attention feed must not break Home. */}, onDone: out.close);
      },
      onPause: () => sub?.pause(),
      onResume: () => sub?.resume(),
      onCancel: () => sub?.cancel(),
    );
    return out.stream;
  }

  /// The bus feed, or null when it fails or ends without a trip. A controller rather than `async*` + `await for`:
  /// cancelling such a body while it waits for the next trip never completes, which hung every `.first`.
  Stream<BusTrip?> _optionalBus(String childId) {
    StreamSubscription<BusTrip>? sub;
    var emitted = false;
    late final StreamController<BusTrip?> out;
    void fallback() {
      if (!emitted && !out.isClosed) {
        emitted = true;
        out.add(null); // Optional bus feed must not block academic data.
      }
    }

    out = StreamController<BusTrip?>(
      onListen: () {
        try {
          sub = _transport.watchTrip(childId).listen(
            (trip) {
              emitted = true;
              out.add(trip);
            },
            onError: (Object _) => fallback(),
            onDone: () {
              fallback();
              out.close();
            },
          );
        } catch (_) {
          fallback();
          out.close();
        }
      },
      onPause: () => sub?.pause(),
      onResume: () => sub?.resume(),
      onCancel: () => sub?.cancel(),
    );
    return out.stream;
  }

  Future<HomeSummary> _build(
    String childId,
    TimetableWeek week,
    AttendanceData attendance,
    List<Homework> homework,
    List<Notice> notices,
    List<LiveClass> live,
    BusTrip? bus,
  ) async {
    final clock = _clock();
    final now = week.utcOffsetMinutes == null ? clock : clock.toUtc().add(Duration(minutes: week.utcOffsetMinutes!));

    final todayRecord = attendance.on(now);
    final isSchoolDay = week.days.contains(now.weekday) && todayRecord?.status != AttendanceStatus.holiday;
    // Not yet handed in and due by tomorrow (overdue items included).
    final due = homework.where((h) => !h.submitted && !h.reviewed && !dateOnly(h.due).isAfter(plusDays(1, from: now))).toList()
      ..sort((a, b) => a.due.compareTo(b.due));
    final sortedNotices = [...notices]
      ..sort((a, b) {
        if (a.needsAction != b.needsAction) return a.needsAction ? -1 : 1;
        return b.date.compareTo(a.date);
      });
    final inReview = homework.where((h) => h.submitted && !h.reviewed).toList()..sort((a, b) => b.due.compareTo(a.due));
    final attended =
        todayRecord != null &&
        const {AttendanceStatus.present, AttendanceStatus.late, AttendanceStatus.halfDay}.contains(todayRecord.status);
    final gate = attended ? await _transport.gateEntryOn(childId, now).catchError((Object _) => null) : null;
    final upcoming = live.where((c) => c.statusAt(now) != LiveStatus.ended).toList()..sort((a, b) => a.start.compareTo(b.start));

    return HomeSummary(
      periods: isSchoolDay ? week.forDay(now.weekday) : const [],
      attendanceToday: todayRecord,
      isSchoolDay: isSchoolDay,
      homeworkDue: due,
      homeworkInReview: inReview,
      termAttendance: attendance.overall.percentage,
      minimumAttendance: attendance.minimumAttendance,
      gateEntry: gate,
      // no card for a child who is not on a school bus
      bus: isSchoolDay && (bus?.onBus ?? false) ? bus : null,
      notices: sortedNotices.take(3).toList(),
      noticesToAck: [...notices.where((n) => n.needsAction)]..sort((a, b) => b.date.compareTo(a.date)),
      nextLiveClass: upcoming.isEmpty ? null : upcoming.first,
    );
  }
}

/// Unpaid invoices that are overdue or due within 30 days, soonest first.
List<Invoice> feesNeedingAttention(FeesData fees, DateTime now) =>
    fees.unpaid.where((i) => !dateOnly(i.due).isAfter(plusDays(30, from: now))).toList();

/// Leave requests approved or declined whose leave ends no more than a week ago, newest first.
List<LeaveRequest> recentLeaveDecisions(List<LeaveRequest> leaves, DateTime now) =>
    leaves.where((l) => l.status != LeaveStatus.pending && !dateOnly(l.to).isBefore(plusDays(-7, from: now))).toList()
      ..sort((a, b) => b.appliedOn.compareTo(a.appliedOn));
