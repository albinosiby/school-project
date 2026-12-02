import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../bloc/attendance_bloc.dart';
import '../models/attendance_models.dart';

Tone attendanceTone(AttendanceStatus s) => switch (s) {
  AttendanceStatus.present => Tone.success,
  AttendanceStatus.absent => Tone.danger,
  AttendanceStatus.late => Tone.warning,
  AttendanceStatus.halfDay => Tone.purple,
  AttendanceStatus.leave => Tone.brand,
  AttendanceStatus.holiday => Tone.neutral,
};

/// Colour of a period dot: green present, red absent, orange late, blue on leave, purple half day.
Color periodDotColor(AttendanceStatus s) => switch (s) {
  AttendanceStatus.present => C.success,
  AttendanceStatus.absent => const Color(0xFFDC2626),
  AttendanceStatus.late => const Color(0xFFF97316),
  AttendanceStatus.leave => C.primary,
  AttendanceStatus.halfDay => C.purple,
  AttendanceStatus.holiday => C.muted,
};

/// A period dot: filled with the mark's colour, or an empty ring when the period is not marked yet.
class PeriodDot extends StatelessWidget {
  const PeriodDot(this.status, {super.key, this.size = 6});
  final AttendanceStatus? status;
  final double size;

  @override
  Widget build(BuildContext context) => Container(
    width: size.r,
    height: size.r,
    decoration: BoxDecoration(
      shape: BoxShape.circle,
      color: status == null ? Colors.transparent : periodDotColor(status!),
      border: status == null ? Border.all(color: C.muted, width: 1.1) : null,
    ),
  );
}

/// "On Track" / "Watch" / "At Risk" label for a term percentage.
(String, Tone) attendanceStanding(double pct, [double minimum = 75]) =>
    pct >= 90 && pct >= minimum
    ? ('On Track', Tone.success)
    : (pct >= minimum ? ('Watch', Tone.warning) : ('At Risk', Tone.danger));

/// Attendance section of the Academics tab (teacher student-profile style): the year's rate, counts, a month
/// calendar with a dot per period (green present, red absent, orange late, ring = not marked) and the absence log.
class AttendanceView extends StatelessWidget {
  const AttendanceView({super.key});

  @override
  Widget build(BuildContext context) =>
      ChildDataView<AttendanceBloc, AttendanceData>(
        create: () => getIt<AttendanceBloc>(),
        isEmpty: (_) => false,
        emptyTitle: 'No attendance yet',
        emptyHint: 'Daily attendance will show here once classes start.',
        emptyIcon: Icons.event_available_outlined,
        builder: (context, data, child) =>
            _AttendanceBody(key: ValueKey(child.id), data: data),
      );
}

class _AttendanceBody extends StatelessWidget {
  const _AttendanceBody({super.key, required this.data});
  final AttendanceData data;

  @override
  Widget build(BuildContext context) {
    final overall = data.overall;
    final (standing, _) = attendanceStanding(
      overall.percentage,
      data.minimumAttendance,
    );
    final attended = overall.present + overall.late + overall.halfDay;
    return ListView(
      key: const Key('section-list'),
      padding: academicListPadding(),
      children: [
        AcademicHero(
          eyebrow: 'Attendance status',
          value: '${overall.percentage.toStringAsFixed(1)}%',
          valueKey: const Key('overall-percent'),
          label: '$standing\n$attended of ${overall.workingDays} school days',
          stats: [
            ('${overall.present}', 'Present'),
            ('${overall.absent + overall.leave}', 'Absent'),
            ('${data.minimumAttendance.toStringAsFixed(0)}%', 'Minimum'),
          ],
        ),
        SizedBox(height: 12.h),
        TitledCard(
          title: 'This year',
          trailing: Text(data.academicYear, style: T.small),
          child: Row(
            children: [
              NumStat('${overall.present}', 'Present', C.successDark),
              NumStat('${overall.absent}', 'Absent', C.danger),
              NumStat('${overall.late}', 'Late', C.warningDark),
              NumStat('${overall.halfDay}', 'Half days', C.purple),
              NumStat('${overall.leave}', 'On leave', C.primary),
            ],
          ),
        ),
        AttendanceCalendarCard(data: data),
        SizedBox(height: 12.h),
        AbsenceLogCard(data: data),
        academicListEnd(),
      ],
    );
  }
}

/// The year's absent and on-leave days, newest first, with an "Apply leave" action.
class AbsenceLogCard extends StatelessWidget {
  const AbsenceLogCard({super.key, required this.data, this.limit});
  final AttendanceData data;

  /// Show at most this many rows (with a "+N more" line).
  final int? limit;

  @override
  Widget build(BuildContext context) {
    final all = data.absences;
    final absences = limit == null || all.length <= limit!
        ? all
        : all.sublist(0, limit);
    return TitledCard(
      title: 'Absence log',
      action: 'Apply leave',
      onAction: () => context.push(RoutePaths.leaveApply),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (absences.isEmpty)
            const MutedNote('No absences recorded this academic year.'),
          for (final r in absences)
            Padding(
              padding: EdgeInsets.symmetric(vertical: 6.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    r.status == AttendanceStatus.leave
                        ? Icons.beach_access_outlined
                        : Icons.event_busy_outlined,
                    size: 18.r,
                    color: toneColors(attendanceTone(r.status)).fg,
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          DateFormat('EEEE, d MMM yyyy').format(r.date),
                          style: T.bodyStrong.copyWith(fontSize: 13.5.sp),
                        ),
                        Text(
                          r.note?.isNotEmpty == true
                              ? r.note!
                              : (r.status == AttendanceStatus.leave
                                    ? 'Approved leave'
                                    : 'Marked by class teacher'),
                          style: T.small,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                    ),
                  ),
                  Pill(r.status.label, tone: attendanceTone(r.status)),
                ],
              ),
            ),
          if (absences.length < all.length)
            Text('+${all.length - absences.length} more', style: T.small),
        ],
      ),
    );
  }
}

/// Month calendar of the child's attendance: month paging, a dot per period of each day, the picked day's periods,
/// the legend and the month's summary line (Academics > Attendance and the student profile).
class AttendanceCalendarCard extends StatefulWidget {
  const AttendanceCalendarCard({super.key, required this.data});
  final AttendanceData data;

  @override
  State<AttendanceCalendarCard> createState() => _AttendanceCalendarCardState();
}

class _AttendanceCalendarCardState extends State<AttendanceCalendarCard> {
  late DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);
  DateTime? _picked;

  DateTime get _first =>
      DateTime(widget.data.firstMonth.year, widget.data.firstMonth.month);
  DateTime get _last => DateTime(DateTime.now().year, DateTime.now().month);
  bool get _canPrev => _month.isAfter(_first);
  bool get _canNext => _month.isBefore(_last);

  void _go(int delta) => setState(() {
    _month = DateTime(_month.year, _month.month + delta);
    _picked = null;
  });

  @override
  Widget build(BuildContext context) {
    final month = widget.data.summaryFor(_month);
    return AppCard(
      radius: R.xl,
      padding: EdgeInsets.all(12.r),
      child: Column(
        children: [
          Row(
            children: [
              IconButton(
                tooltip: 'Previous month',
                onPressed: _canPrev ? () => _go(-1) : null,
                icon: Icon(Icons.chevron_left_rounded, size: 22.r),
              ),
              Expanded(
                child: Column(
                  children: [
                    Text(
                      fmtMonth(_month),
                      key: const Key('month-title'),
                      textAlign: TextAlign.center,
                      style: T.h3,
                    ),
                    Text(
                      month.workingDays == 0
                          ? 'No school days'
                          : '${month.workingDays} days • ${month.absent + month.leave} absent',
                      style: T.small.copyWith(fontSize: 11.sp),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'Next month',
                onPressed: _canNext ? () => _go(1) : null,
                icon: Icon(Icons.chevron_right_rounded, size: 22.r),
              ),
            ],
          ),
          _CalendarGrid(
            month: _month,
            data: widget.data,
            picked: _picked,
            onPick: (d) => setState(() => _picked = d),
          ),
          SizedBox(height: 10.h),
          _DayDetail(day: _picked, data: widget.data),
          SizedBox(height: 10.h),
          Wrap(
            spacing: 12.w,
            runSpacing: 6.h,
            children: [
              for (final s in const [
                AttendanceStatus.present,
                AttendanceStatus.absent,
                AttendanceStatus.late,
                AttendanceStatus.leave,
              ])
                _LegendDot(status: s),
              const _LegendDot(status: null),
            ],
          ),
          SizedBox(height: 10.h),
          Align(
            alignment: Alignment.centerLeft,
            child: Text(
              month.workingDays == 0
                  ? 'No school days recorded this month.'
                  : 'This month: ${month.percentage.toStringAsFixed(0)}% · ${month.present} present, ${month.absent + month.leave} absent, ${month.late} late',
              key: const Key('month-summary'),
              style: T.small,
            ),
          ),
        ],
      ),
    );
  }
}

class _DayDetail extends StatelessWidget {
  const _DayDetail({required this.day, required this.data});
  final DateTime? day;
  final AttendanceData data;

  @override
  Widget build(BuildContext context) {
    final d = day;
    if (d == null) {
      return Text(
        'Tap a date to see each period.',
        style: T.small.copyWith(color: C.muted),
      );
    }
    final r = data.on(d);
    final periods = data.periodsOn(d);
    final weekend = d.weekday > DateTime.friday;
    final label =
        r?.status.label ??
        (periods.isNotEmpty
            ? 'Not marked'
            : (weekend
                  ? 'Weekend'
                  : (d.isAfter(DateTime.now()) ? 'Upcoming' : 'No record')));
    return Container(
      key: const Key('day-detail'),
      width: double.infinity,
      padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
      decoration: BoxDecoration(
        color: C.surfaceLow,
        borderRadius: BorderRadius.circular(R.sm),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(fmtDate(d, year: true), style: T.smallStrong),
                    if (r?.note != null)
                      Text(
                        r!.note!,
                        style: T.small.copyWith(color: C.onSurfaceVariant),
                      ),
                  ],
                ),
              ),
              Pill(
                label,
                tone: r == null ? Tone.neutral : attendanceTone(r.status),
              ),
            ],
          ),
          if (periods.isNotEmpty) ...[
            SizedBox(height: 8.h),
            for (final p in periods)
              Padding(
                key: Key('period-${p.number}'),
                padding: EdgeInsets.symmetric(vertical: 4.h),
                child: Row(
                  children: [
                    PeriodDot(p.status, size: 10),
                    SizedBox(width: 10.w),
                    SizedBox(
                      width: 26.w,
                      child: Text(
                        'P${p.number}',
                        style: T.smallStrong.copyWith(color: C.slate),
                      ),
                    ),
                    Expanded(
                      child: Text(
                        p.subject.isEmpty ? 'Period ${p.number}' : p.subject,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: T.small.copyWith(
                          color: C.ink,
                          fontSize: 12.5.sp,
                        ),
                      ),
                    ),
                    Text(
                      p.status?.label ?? 'Not marked',
                      style: T.smallStrong.copyWith(
                        color: p.status == null
                            ? C.muted
                            : periodDotColor(p.status!),
                      ),
                    ),
                  ],
                ),
              ),
          ],
        ],
      ),
    );
  }
}

class _LegendDot extends StatelessWidget {
  const _LegendDot({required this.status});
  final AttendanceStatus? status;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      PeriodDot(status, size: 9),
      SizedBox(width: 4.w),
      Text(
        status?.label ?? 'Not marked',
        style: T.small.copyWith(fontSize: 11.sp, color: C.onSurfaceVariant),
      ),
    ],
  );
}

class _CalendarGrid extends StatelessWidget {
  const _CalendarGrid({
    required this.month,
    required this.data,
    required this.picked,
    required this.onPick,
  });
  final DateTime month;
  final AttendanceData data;
  final DateTime? picked;
  final ValueChanged<DateTime> onPick;

  @override
  Widget build(BuildContext context) {
    final days = DateTime(month.year, month.month + 1, 0).day;
    final lead =
        DateTime(month.year, month.month, 1).weekday - 1; // Monday first
    final rows = ((lead + days) / 7).ceil();
    return Column(
      children: [
        Row(
          children: [
            for (final d in const ['M', 'T', 'W', 'T', 'F', 'S', 'S'])
              Expanded(
                child: Center(
                  child: Text(
                    d,
                    style: T.small.copyWith(
                      fontSize: 11.sp,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
          ],
        ),
        SizedBox(height: 4.h),
        for (var r = 0; r < rows; r++)
          Row(
            children: [
              for (var c = 0; c < 7; c++)
                Expanded(
                  child: Builder(
                    builder: (_) {
                      final n = r * 7 + c - lead + 1;
                      if (n < 1 || n > days)
                        return SizedBox(height: 52.h + 4.r);
                      final date = DateTime(month.year, month.month, n);
                      return _DayCell(
                        date: date,
                        record: data.on(date),
                        periods: data.periodsOn(date),
                        selected: picked != null && sameDay(picked!, date),
                        onTap: () => onPick(date),
                      );
                    },
                  ),
                ),
            ],
          ),
      ],
    );
  }
}

/// A calendar day: the date over one dot per period (green present, red absent, orange late, ring = not marked).
/// Without a timetable or period marks it falls back to one dot tinted by the day's mark; today is outlined.
class _DayCell extends StatelessWidget {
  const _DayCell({
    required this.date,
    required this.record,
    required this.periods,
    required this.selected,
    required this.onTap,
  });
  final DateTime date;
  final AttendanceRecord? record;
  final List<PeriodMark> periods;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final isToday = sameDay(date, DateTime.now());
    final weekend = date.weekday > DateTime.friday;
    final status = record?.status;
    final holiday = status == AttendanceStatus.holiday;
    final absentCount = periods
        .where((p) => p.status == AttendanceStatus.absent)
        .length;
    final lateCount = periods
        .where((p) => p.status == AttendanceStatus.late)
        .length;
    final unmarked = periods.where((p) => p.status == null).length;
    final summary = periods.isEmpty
        ? (status?.label ?? (weekend ? 'weekend' : 'no record'))
        : '${periods.length} periods${absentCount > 0 ? ', $absentCount absent' : ''}${lateCount > 0 ? ', $lateCount late' : ''}${unmarked > 0 ? ', $unmarked not marked' : ''}';
    return Semantics(
      button: true,
      label: '${fmtDate(date)}: $summary',
      child: GestureDetector(
        key: Key('day-${date.day}'),
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 52.h,
          margin: EdgeInsets.all(2.r),
          padding: EdgeInsets.fromLTRB(2.w, 5.h, 2.w, 4.h),
          decoration: BoxDecoration(
            color: selected
                ? C.primarySoft
                : (holiday
                      ? C.surfaceLow
                      : (periods.isEmpty && status != null
                            ? toneColors(
                                attendanceTone(status),
                              ).bg.withValues(alpha: .6)
                            : Colors.transparent)),
            borderRadius: BorderRadius.circular(R.sm),
            border: selected
                ? Border.all(color: C.primary, width: 1.6)
                : (isToday ? Border.all(color: C.primary, width: 1.2) : null),
          ),
          child: Column(
            children: [
              Text(
                '${date.day}',
                style: T.smallStrong.copyWith(
                  fontSize: 12.sp,
                  color: selected
                      ? C.primaryDark
                      : (record == null && periods.isEmpty
                            ? (weekend ? C.muted : C.slate)
                            : C.ink),
                  fontWeight: record == null
                      ? FontWeight.w500
                      : FontWeight.w700,
                ),
              ),
              const Spacer(),
              if (periods.isNotEmpty)
                Wrap(
                  alignment: WrapAlignment.center,
                  spacing: 2.5.r,
                  runSpacing: 2.5.r,
                  children: [
                    for (final p in periods) PeriodDot(p.status, size: 5.5),
                  ],
                )
              else if (status != null && !holiday)
                PeriodDot(status, size: 6),
            ],
          ),
        ),
      ),
    );
  }
}
