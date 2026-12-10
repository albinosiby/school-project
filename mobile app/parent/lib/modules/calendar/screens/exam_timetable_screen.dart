import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/calendar_bloc.dart';
import '../models/calendar_models.dart';

/// "10:00 AM – 11:30 AM" ("" when the paper has no time).
String paperTimeLine(ExamPaper p) => p.startMinute == null ? '' : [fmtMinute(p.startMinute!), if (p.endMinute != null) fmtMinute(p.endMinute!)].join(' – ');

/// "Today", "Tomorrow" or "In 5 days" for a day at or after [now].
String daysAwayLine(DateTime day, DateTime now) {
  final n = dateOnly(day).difference(dateOnly(now)).inDays;
  return n <= 0 ? 'Today' : (n == 1 ? 'Tomorrow' : 'In $n days');
}

/// More > Exam timetable: every published exam of the child's class, paper by paper, with the day, the time and
/// the exam room. The exam-day morning reminder opens this screen.
class ExamTimetableScreen extends StatelessWidget {
  const ExamTimetableScreen({super.key, this.clock});

  /// Replaces the wall clock in tests.
  final DateTime Function()? clock;

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Exam timetable',
    fallbackRoute: RoutePaths.more,
    body: Column(
      children: [
        const ChildSwitcher(),
        Expanded(
          child: ChildDataView<SchoolYearBloc, SchoolYear>(
            create: () => getIt<SchoolYearBloc>(),
            isEmpty: (d) => d.exams.isEmpty,
            emptyTitle: 'No exam timetable yet',
            emptyHint: 'The school\'s exam timetables will appear here once they are published.',
            emptyIcon: Icons.event_note_outlined,
            builder: (context, data, child) {
              final now = (clock ?? DateTime.now)();
              final next = data.nextPaper(now);
              final live = [for (final e in data.exams) if (!e.overAt(now)) e];
              final done = [for (final e in data.exams) if (e.overAt(now)) e];
              return ListView(
                key: const Key('exam-timetable-list'),
                padding: academicListPadding(),
                children: [
                  AcademicHero(
                    eyebrow: next == null ? 'Exam timetable' : 'Next exam · ${daysAwayLine(next.$2.date, now)}',
                    value: next == null ? '—' : next.$2.subject,
                    valueKey: const Key('next-paper'),
                    label: next == null ? 'No paper coming up' : [fmtDate(next.$2.date), paperTimeLine(next.$2)].where((s) => s.isNotEmpty).join(' · '),
                    stats: [
                      ('${[for (final e in live) ...e.papers.where((p) => !p.called && p.endsAt.isAfter(now))].length}', 'Papers left'),
                    ],
                  ),
                  SizedBox(height: 6.h),
                  if (live.isNotEmpty) GroupLabel('Going on & coming up', count: live.length),
                  for (final e in live) _ExamCard(e, now: now, key: ValueKey('exam-${e.id}')),
                  if (done.isNotEmpty) GroupLabel('Over', count: done.length),
                  for (final e in done) _ExamCard(e, now: now, key: ValueKey('exam-${e.id}')),
                  SizedBox(height: 24.h),
                ],
              );
            },
          ),
        ),
      ],
    ),
  );
}

class _ExamCard extends StatelessWidget {
  const _ExamCard(this.exam, {super.key, required this.now});
  final ExamTimetable exam;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final first = exam.first!, last = exam.last!;
    return TitledCard(
      title: exam.title,
      trailing: Text(first == last ? fmtShort(first) : '${fmtShort(first)} – ${fmtShort(last)}', style: T.small),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, p) in exam.papers.indexed) ...[
            if (i > 0) Divider(height: 18.h, color: C.border),
            _PaperRow(p, now: now),
          ],
          if (exam.instructions.isNotEmpty) ...[
            SizedBox(height: 12.h),
            Container(
              padding: EdgeInsets.all(10.r),
              decoration: BoxDecoration(color: C.primarySoft, borderRadius: BorderRadius.circular(R.md)),
              child: Text(exam.instructions, style: T.small),
            ),
          ],
        ],
      ),
    );
  }
}

class _PaperRow extends StatelessWidget {
  const _PaperRow(this.p, {required this.now});
  final ExamPaper p;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final today = dateOnly(p.date) == dateOnly(now);
    final over = !p.endsAt.isAfter(now);
    final tone = p.called ? Tone.warning : (over ? Tone.neutral : (today ? Tone.danger : Tone.brand));
    final time = paperTimeLine(p);
    return Semantics(
      label: 'Paper ${p.subject}',
      child: Row(
        key: ValueKey('paper-${p.id}'),
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          DateBlock(date: p.date, tone: tone),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(p.subject, style: T.bodyStrong.copyWith(fontSize: 15.sp, decoration: p.status == 'Cancelled' ? TextDecoration.lineThrough : null), maxLines: 2, overflow: TextOverflow.ellipsis),
                SizedBox(height: 2.h),
                Text([kWeekdayLong(p.date), if (time.isNotEmpty) time].join(' · '), style: T.small),
                SizedBox(height: 8.h),
                Wrap(
                  spacing: 6.w,
                  runSpacing: 6.h,
                  children: [
                    if (p.called) Pill(p.status, tone: Tone.warning, dot: true) else if (today && !over) const Pill('Today', tone: Tone.danger, dot: true) else if (over) const Pill('Done', tone: Tone.neutral),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// "Monday"
String kWeekdayLong(DateTime d) => const ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][d.weekday - 1];
