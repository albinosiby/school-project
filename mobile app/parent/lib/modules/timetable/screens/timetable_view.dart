import 'dart:async';
import 'package:flutter/material.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../bloc/timetable_bloc.dart';
import '../models/timetable_models.dart';

const _dayNames = {1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun'};

const _dayLong = {1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday'};

/// Timetable section of the Academics tab (teacher Timetable style): this week's day strip with today highlighted,
/// the class in progress, the chosen day's timeline and the weekly subject load.
class TimetableView extends StatelessWidget {
  const TimetableView({super.key});

  @override
  Widget build(BuildContext context) => ChildDataView<TimetableBloc, TimetableWeek>(
    create: () => getIt<TimetableBloc>(),
    isEmpty: (d) => d.periods.isEmpty,
    emptyTitle: 'No timetable yet',
    emptyHint: 'The class timetable will appear here once it is published.',
    emptyIcon: Icons.calendar_today_outlined,
    builder: (context, week, child) => _TimetableBody(key: ValueKey(child.id), week: week),
  );
}

class _TimetableBody extends StatefulWidget {
  const _TimetableBody({super.key, required this.week});
  final TimetableWeek week;

  @override
  State<_TimetableBody> createState() => _TimetableBodyState();
}

class _TimetableBodyState extends State<_TimetableBody> {
  Timer? _tick;
  late DateTime _now = widget.week.now;
  late int _day = _todayOrFirst;

  int get _todayOrFirst => widget.week.days.contains(_now.weekday) ? _now.weekday : widget.week.days.first;

  @override
  void initState() {
    super.initState();
    // keeps "Now" and the minutes left current while the screen is open
    _tick = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() => _now = widget.week.now);
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final now = _now;
    final monday = dateOnly(now).subtract(Duration(days: now.weekday - 1));
    final periods = widget.week.forDay(_day);
    final lessons = periods.where((p) => !p.isBreak).toList();
    final breaks = periods.length - lessons.length;
    final load = <String, int>{};
    for (final p in widget.week.periods.where((p) => !p.isBreak)) {
      load[p.subject] = (load[p.subject] ?? 0) + 1;
    }
    final subjects = load.entries.toList()..sort((a, b) => b.value.compareTo(a.value));
    final weekTotal = widget.week.periods.where((p) => !p.isBreak).length;
    final isToday = _day == now.weekday;
    final live = isToday ? periods.where((p) => p.isNow(now)).firstOrNull : null;
    final next = isToday && live == null
        ? periods.where((p) => !p.isBreak && p.startMinute > now.hour * 60 + now.minute).firstOrNull
        : null;
    final date = monday.add(Duration(days: _day - 1));
    return ListView(
      key: const Key('section-list'),
      padding: academicListPadding(),
      children: [
        Row(
          children: [
            Expanded(
              child: Text.rich(
                TextSpan(
                  children: [
                    TextSpan(text: isToday ? 'Today, ${fmtShort(date)}\n' : '${_dayNames[_day]}, ${fmtShort(date)}\n', style: T.h2),
                    TextSpan(text: 'Week of ${fmtShort(monday)}', style: T.small),
                  ],
                ),
                maxLines: 2,
              ),
            ),
            if (!isToday && widget.week.days.contains(now.weekday))
              OutlinedButton(
                onPressed: () => setState(() => _day = now.weekday),
                style: OutlinedButton.styleFrom(
                  minimumSize: Size(0, 40.h),
                  padding: EdgeInsets.symmetric(horizontal: 12.w),
                  side: const BorderSide(color: C.border),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(R.md)),
                ),
                child: Text('Today', style: T.smallStrong.copyWith(color: C.primary)),
              ),
          ],
        ),
        SizedBox(height: 12.h),
        Row(
          children: [
            for (final d in widget.week.days)
              Expanded(
                child: Padding(
                  padding: EdgeInsets.symmetric(horizontal: 3.w),
                  child: _DayTile(
                    day: d,
                    date: monday.add(Duration(days: d - 1)),
                    count: widget.week.forDay(d).where((p) => !p.isBreak).length,
                    selected: d == _day,
                    today: d == now.weekday,
                    onTap: () => setState(() => _day = d),
                  ),
                ),
              ),
          ],
        ),
        SizedBox(height: 14.h),
        if (live != null && !live.isBreak) ...[
          _LiveCard(period: live, now: now),
          SizedBox(height: 12.h),
        ] else if (next != null) ...[
          _NextStrip(period: next, now: now),
          SizedBox(height: 12.h),
        ],
        Padding(
          padding: EdgeInsets.only(bottom: 10.h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(_dayLong[_day]!, key: const Key('timetable-day'), style: T.h2),
              Text(
                periods.isEmpty
                    ? 'No classes'
                    : [
                        '${lessons.length} periods • ${fmtMinute(periods.first.startMinute)} – ${fmtMinute(periods.last.endMinute)}',
                        if (breaks > 0) '$breaks ${breaks == 1 ? 'break' : 'breaks'}',
                      ].join(' • '),
                style: T.small,
              ),
            ],
          ),
        ),
        if (periods.isEmpty)
          AppCard(
            radius: R.xl,
            child: AppEmptyState('No periods', hint: 'Nothing is scheduled for this day.', icon: Icons.event_busy_outlined),
          )
        else
          _Timeline(periods: periods, now: now, isToday: isToday),
        SizedBox(height: 6.h),
        TitledCard(
          title: 'Weekly load',
          trailing: Text('$weekTotal periods / week', style: T.small),
          child: Column(
            children: [
              for (final e in subjects)
                Padding(
                  padding: EdgeInsets.symmetric(vertical: 5.h),
                  child: Row(
                    children: [
                      SizedBox(
                        width: 110.w,
                        child: Text(e.key, style: T.bodyStrong.copyWith(fontSize: 13.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
                      ),
                      Expanded(child: AppProgress(e.value / subjects.first.value, height: 6)),
                      SizedBox(width: 10.w),
                      SizedBox(
                        width: 26.w,
                        child: Text('${e.value}', textAlign: TextAlign.end, style: T.smallStrong),
                      ),
                    ],
                  ),
                ),
            ],
          ),
        ),
        academicListEnd(),
      ],
    );
  }
}

/// Weekday chip: short day, date and the number of periods. The picked day is filled; today carries a tinted
/// border and a "Today" dot so the two read apart.
class _DayTile extends StatelessWidget {
  const _DayTile({
    required this.day,
    required this.date,
    required this.count,
    required this.selected,
    required this.today,
    required this.onTap,
  });
  final int day, count;
  final DateTime date;
  final bool selected, today;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    label: '${_dayLong[day]} ${date.day}, $count periods${today ? ', today' : ''}',
    child: InkWell(
      key: Key('day-tile-$day'),
      borderRadius: BorderRadius.circular(R.lg),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        height: 68.h,
        decoration: BoxDecoration(
          color: selected ? C.primary : (today ? C.primarySoft : C.bg),
          borderRadius: BorderRadius.circular(R.lg),
          border: Border.all(color: selected ? C.primary : (today ? C.primary.withValues(alpha: .5) : C.border)),
        ),
        child: Column(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Text(
              today ? 'TODAY' : _dayNames[day]!.toUpperCase(),
              style: T.small.copyWith(fontSize: 9.5.sp, fontWeight: FontWeight.w700, color: selected ? Colors.white70 : (today ? C.primary : C.slate)),
            ),
            FittedBox(child: Text('${date.day}', style: T.h3.copyWith(color: selected ? Colors.white : C.ink))),
            SizedBox(height: 3.h),
            Container(
              padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
              decoration: BoxDecoration(
                color: selected ? Colors.white.withValues(alpha: .2) : C.surface,
                borderRadius: BorderRadius.circular(R.pill),
              ),
              child: Text(
                count == 0 ? '–' : '$count',
                style: T.small.copyWith(fontSize: 10.sp, fontWeight: FontWeight.w700, color: selected ? Colors.white : C.slate),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// The period in progress right now.
class _LiveCard extends StatelessWidget {
  const _LiveCard({required this.period, required this.now});
  final Period period;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final length = period.endMinute - period.startMinute;
    final done = (now.hour * 60 + now.minute - period.startMinute).clamp(0, length);
    return PanelCard(
      padding: EdgeInsets.all(14.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Pill('NOW IN CLASS', tone: Tone.brand, dot: true),
              SizedBox(width: 8.w),
              Expanded(
                child: Text(
                  '${period.number == null ? '' : 'Period ${period.number} • '}${fmtMinute(period.startMinute)} – ${fmtMinute(period.endMinute)}',
                  style: T.small,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              Text('${length - done} min left', style: T.smallStrong.copyWith(color: C.primary)),
            ],
          ),
          SizedBox(height: 8.h),
          Text(period.subject, style: T.h1, maxLines: 1, overflow: TextOverflow.ellipsis),
          Text([period.teacher, period.room].where((e) => e.isNotEmpty).join(' • '), style: T.body, maxLines: 1, overflow: TextOverflow.ellipsis),
          SizedBox(height: 10.h),
          AppProgress(length == 0 ? 0 : done / length),
        ],
      ),
    );
  }
}

/// "Up next" strip on today when no period is running.
class _NextStrip extends StatelessWidget {
  const _NextStrip({required this.period, required this.now});
  final Period period;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final mins = period.startMinute - (now.hour * 60 + now.minute);
    return AppCard(
      radius: R.lg,
      color: C.panel,
      border: C.panelBorder,
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
      child: Row(
        children: [
          const IconTile(Icons.schedule_rounded, size: 36),
          SizedBox(width: 10.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('Up next • ${period.subject}', style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                Text(
                  '${fmtMinute(period.startMinute)}${period.room.isEmpty ? '' : ' • ${period.room}'}',
                  style: T.small,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          Text(mins >= 60 ? 'in ${mins ~/ 60}h ${mins % 60}m' : 'in $mins min', style: T.smallStrong.copyWith(color: C.primary)),
        ],
      ),
    );
  }
}

/// Vertical timeline: times on the left, a rail with a dot per period, a card per period and a thin row per break.
class _Timeline extends StatelessWidget {
  const _Timeline({required this.periods, required this.now, required this.isToday});
  final List<Period> periods;
  final DateTime now;
  final bool isToday;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (var i = 0; i < periods.length; i++) _row(periods[i], periods[i].number ?? i + 1),
    ],
  );

  Widget _row(Period p, int index) {
    final live = isToday && p.isNow(now);
    final over = isToday && p.isOver(now);
    if (p.isBreak) {
      return _rail(
        time: fmtMinute(p.startMinute),
        dot: _Dot(color: C.warning, filled: over || live, pulse: live),
        child: Padding(
          padding: EdgeInsets.symmetric(vertical: 8.h),
          child: Row(
            children: [
              Icon(Icons.local_cafe_outlined, size: 16.r, color: C.warningDark),
              SizedBox(width: 6.w),
              Expanded(
                child: Text(
                  '${p.subject} • ${fmtMinute(p.startMinute)} – ${fmtMinute(p.endMinute)}',
                  style: T.small.copyWith(color: C.warningDark, fontWeight: FontWeight.w600),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ],
          ),
        ),
      );
    }
    final (label, tone) = !isToday
        ? (null, Tone.neutral)
        : live
        ? ('Now', Tone.brand)
        : over
        ? ('Done', Tone.success)
        : ('Upcoming', Tone.neutral);
    return _rail(
      time: fmtMinute(p.startMinute),
      end: fmtMinute(p.endMinute),
      dot: _Dot(color: live ? C.primary : C.primary.withValues(alpha: .6), filled: over || live, pulse: live),
      child: AppCard(
        radius: R.lg,
        padding: EdgeInsets.fromLTRB(12.w, 10.h, 10.w, 10.h),
        margin: EdgeInsets.only(bottom: 10.h),
        color: live ? C.primarySoft : C.bg,
        border: live ? C.primary.withValues(alpha: .4) : C.border,
        child: Row(
          children: [
            Container(
              width: 3.w,
              height: 36.h,
              decoration: BoxDecoration(color: C.primary.withValues(alpha: over ? .25 : .6), borderRadius: BorderRadius.circular(2.r)),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(p.subject, style: T.h3.copyWith(color: over ? C.slate : C.ink), maxLines: 1, overflow: TextOverflow.ellipsis),
                  SizedBox(height: 2.h),
                  Text(
                    ['Period $index', if (p.teacher.isNotEmpty) p.teacher, if (p.room.isNotEmpty) p.room].join(' • '),
                    style: T.small,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (label != null) ...[
              SizedBox(width: 6.w),
              Pill(label, tone: tone, dot: live, icon: over ? Icons.check_circle_outline_rounded : null),
            ],
          ],
        ),
      ),
    );
  }

  Widget _rail({required String time, String? end, required Widget dot, required Widget child}) => IntrinsicHeight(
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SizedBox(
          width: 52.w,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              SizedBox(height: 8.h),
              Text(time, style: T.smallStrong.copyWith(fontSize: 10.5.sp), maxLines: 1),
              if (end != null) Text(end, style: T.small.copyWith(fontSize: 9.5.sp, color: C.muted), maxLines: 1),
            ],
          ),
        ),
        SizedBox(
          width: 24.w,
          child: Stack(
            alignment: Alignment.topCenter,
            children: [
              Positioned.fill(child: Center(child: Container(width: 2.w, color: C.border))),
              Padding(padding: EdgeInsets.only(top: 10.h), child: dot),
            ],
          ),
        ),
        Expanded(child: child),
      ],
    ),
  );
}

class _Dot extends StatelessWidget {
  const _Dot({required this.color, required this.filled, required this.pulse});
  final Color color;
  final bool filled, pulse;

  @override
  Widget build(BuildContext context) => Container(
    width: pulse ? 14.r : 10.r,
    height: pulse ? 14.r : 10.r,
    decoration: BoxDecoration(
      color: filled ? color : C.bg,
      shape: BoxShape.circle,
      border: Border.all(color: color, width: 2),
      boxShadow: pulse ? [BoxShadow(color: color.withValues(alpha: .35), blurRadius: 8, spreadRadius: 2)] : null,
    ),
  );
}
