import 'package:equatable/equatable.dart';
import '../../../utils/helpers/date_helper.dart';

enum AttendanceStatus { present, absent, late, halfDay, leave, holiday }

extension AttendanceStatusX on AttendanceStatus {
  String get label => switch (this) {
    AttendanceStatus.present => 'Present',
    AttendanceStatus.absent => 'Absent',
    AttendanceStatus.late => 'Late',
    AttendanceStatus.halfDay => 'Half day',
    AttendanceStatus.leave => 'On leave',
    AttendanceStatus.holiday => 'Holiday',
  };
}

class AttendanceRecord extends Equatable {
  const AttendanceRecord({
    required this.date,
    required this.status,
    this.note,
    this.periods = const {},
  });
  final DateTime date;
  final AttendanceStatus status;
  final String? note;

  /// The teachers' mark per period number (present / absent / late / leave); empty when only the day is known.
  final Map<int, AttendanceStatus> periods;

  @override
  List<Object?> get props => [date, status, note, periods];
}

/// One teaching period of the child's timetable on a weekday.
class PeriodSlot extends Equatable {
  const PeriodSlot(this.number, this.subject);
  final int number;
  final String subject;

  @override
  List<Object?> get props => [number, subject];
}

/// A calendar dot: the period (number, subject when known) and its mark; [status] null = not marked yet.
class PeriodMark extends Equatable {
  const PeriodMark(this.number, this.subject, this.status);
  final int number;
  final String subject;
  final AttendanceStatus? status;

  @override
  List<Object?> get props => [number, subject, status];
}

class AttendanceSummary extends Equatable {
  const AttendanceSummary({
    required this.present,
    required this.absent,
    required this.late,
    required this.halfDay,
    required this.leave,
  });
  final int present, absent, late, halfDay, leave;

  factory AttendanceSummary.of(Iterable<AttendanceRecord> records) {
    int c(AttendanceStatus s) => records.where((r) => r.status == s).length;
    return AttendanceSummary(
      present: c(AttendanceStatus.present),
      absent: c(AttendanceStatus.absent),
      late: c(AttendanceStatus.late),
      halfDay: c(AttendanceStatus.halfDay),
      leave: c(AttendanceStatus.leave),
    );
  }

  /// School days counted (holidays are excluded).
  int get workingDays => present + absent + late + halfDay + leave;

  /// Late counts as attended, half day as half. Leave counts as not attended. 0..100.
  double get percentage => workingDays == 0
      ? 0
      : (present + late + halfDay * 0.5) / workingDays * 100;

  @override
  List<Object?> get props => [present, absent, late, halfDay, leave];
}

/// A term of daily records for one child.
class AttendanceData extends Equatable {
  const AttendanceData(
    this.records, {
    this.minimumAttendance = 75,
    this.academicYear = '',
    this.plan = const {},
  });
  final double minimumAttendance;
  final String academicYear;
  final List<AttendanceRecord> records;

  /// The timetable's teaching periods per weekday (DateTime.monday..sunday); empty when the timetable is unknown.
  final Map<int, List<PeriodSlot>> plan;

  AttendanceData withPlan(Map<int, List<PeriodSlot>> plan) => AttendanceData(
    records,
    minimumAttendance: minimumAttendance,
    academicYear: academicYear,
    plan: plan,
  );

  /// One dot per period of [day]: the timetable's periods with their marks (unmarked = null), then any marked period
  /// the timetable does not list. Empty for holidays, days without a timetable and future days.
  List<PeriodMark> periodsOn(DateTime day, {DateTime? now}) {
    final r = on(day);
    if (r?.status == AttendanceStatus.holiday) return const [];
    final marks = r?.periods ?? const <int, AttendanceStatus>{};
    final slots = plan[day.weekday] ?? const <PeriodSlot>[];
    if (slots.isEmpty && marks.isEmpty) return const [];
    if (marks.isEmpty &&
        r == null &&
        dateOnly(day).isAfter(dateOnly(now ?? DateTime.now())))
      return const [];
    final out = [
      for (final s in slots) PeriodMark(s.number, s.subject, marks[s.number]),
    ];
    final listed = {for (final s in slots) s.number};
    for (final n in marks.keys.toList()..sort()) {
      if (!listed.contains(n)) out.add(PeriodMark(n, '', marks[n]));
    }
    return out..sort((a, b) => a.number.compareTo(b.number));
  }

  AttendanceSummary get overall => AttendanceSummary.of(records);

  Iterable<AttendanceRecord> forMonth(DateTime month) => records.where(
    (r) => r.date.year == month.year && r.date.month == month.month,
  );
  AttendanceSummary summaryFor(DateTime month) =>
      AttendanceSummary.of(forMonth(month));

  AttendanceRecord? on(DateTime day) {
    for (final r in records) {
      if (sameDay(r.date, day)) return r;
    }
    return null;
  }

  /// Absent / on-leave days, newest first.
  List<AttendanceRecord> get absences =>
      records
          .where(
            (r) =>
                r.status == AttendanceStatus.absent ||
                r.status == AttendanceStatus.leave,
          )
          .toList()
        ..sort((a, b) => b.date.compareTo(a.date));

  DateTime get firstMonth => records.isEmpty
      ? today()
      : records.map((r) => r.date).reduce((a, b) => a.isBefore(b) ? a : b);

  @override
  List<Object?> get props => [records, minimumAttendance, academicYear, plan];
}
