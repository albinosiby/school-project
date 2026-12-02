import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../../timetable/models/timetable_models.dart';

/// "Today's Schedule" as horizontal period cards, like the teacher app: done periods carry a tick, the period
/// in progress is the dark card, breaks are amber. Off days and empty days show one card instead.
class HomeSchedule extends StatelessWidget {
  const HomeSchedule({
    super.key,
    required this.periods,
    required this.isSchoolDay,
    required this.now,
    this.onTap,
  });
  final List<Period> periods;
  final bool isSchoolDay;
  final DateTime now;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    if (!isSchoolDay || periods.isEmpty) {
      return AppCard(
        radius: R.lg,
        onTap: onTap,
        child: Row(
          children: [
            const IconTile(Icons.weekend_outlined, tone: Tone.neutral),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(isSchoolDay ? 'No periods scheduled' : 'No school today', style: T.h3),
                  Text(isSchoolDay ? 'The timetable has nothing for today.' : 'Enjoy the day off.', style: T.small),
                ],
              ),
            ),
          ],
        ),
      );
    }
    final sorted = [...periods]..sort((a, b) => a.startMinute.compareTo(b.startMinute));
    var n = 0;
    final cards = <Widget>[
      for (final p in sorted)
        _PeriodCard(
          period: p,
          number: p.isBreak ? null : (p.number ?? ++n),
          done: p.isOver(now),
          live: p.isNow(now),
          onTap: onTap,
        ),
    ];
    // start the strip at the period in progress (or the next one)
    final first = sorted.indexWhere((p) => !p.isOver(now));
    final width = 148.w, gap = 10.w;
    return SizedBox(
      height: 112.h,
      child: ListView.separated(
        key: const Key('home-schedule'),
        controller: ScrollController(initialScrollOffset: first <= 0 ? 0 : first * (width + gap)),
        scrollDirection: Axis.horizontal,
        padding: EdgeInsets.only(right: 4.w),
        itemCount: cards.length,
        separatorBuilder: (_, _) => SizedBox(width: gap),
        itemBuilder: (_, i) => SizedBox(width: width, child: cards[i]),
      ),
    );
  }
}

class _PeriodCard extends StatelessWidget {
  const _PeriodCard({required this.period, required this.number, required this.done, required this.live, this.onTap});
  final Period period;
  final int? number;
  final bool done, live;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final brk = period.isBreak;
    final fg = live ? Colors.white : C.ink;
    final top = live ? 'IN PROGRESS' : (brk ? (period.subject.isEmpty ? 'Break' : period.subject) : 'Period $number');
    final title = brk ? '${period.endMinute - period.startMinute} minutes' : period.subject;
    final sub = [fmtMinute(period.startMinute), if (!brk && period.room.isNotEmpty) period.room].join(' • ');
    return Semantics(
      label: '$top, $title, $sub${done ? ', done' : ''}',
      excludeSemantics: true,
      child: AppCard(
        onTap: onTap,
        radius: R.lg,
        padding: EdgeInsets.all(12.r),
        color: live ? C.primaryDark : (brk ? C.warningSoft : C.bg),
        border: live ? C.primaryDark : (brk ? C.warningSoft : C.border),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    top,
                    style: T.small.copyWith(
                      color: live ? Colors.white : (brk ? C.warningDark : C.slate),
                      fontWeight: live ? FontWeight.w800 : FontWeight.w600,
                    ),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                if (done) Icon(Icons.check_circle_outline_rounded, size: 20.r, color: C.success),
              ],
            ),
            Text(title, style: T.h3.copyWith(color: fg), maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
              brk ? sub : [sub, if (period.teacher.isNotEmpty && live) period.teacher].join(' • '),
              style: T.small.copyWith(color: live ? Colors.white70 : C.slate),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }
}
