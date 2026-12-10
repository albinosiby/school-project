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
import 'exam_timetable_screen.dart' show daysAwayLine;

/// "Fri, 17 Jul" or "Fri, 17 Jul – Wed, 22 Jul · 6 days".
String entryDatesLine(CalendarEntry e) => e.days == 1 ? fmtDate(e.start) : '${fmtDate(e.start)} – ${fmtDate(e.end)} · ${e.days} days';

/// More > Academic calendar: the terms, exams and holidays of the child's grade for the year, the weekly off days,
/// and what is next. Days and dates come from the school's settings (Academic Calendar on the web).
class AcademicCalendarScreen extends StatelessWidget {
  const AcademicCalendarScreen({super.key, this.clock});

  /// Replaces the wall clock in tests.
  final DateTime Function()? clock;

  static (String, Tone, IconData) _look(CalendarKind k) => switch (k) {
    CalendarKind.term => ('Term', Tone.brand, Icons.flag_outlined),
    CalendarKind.exam => ('Exam', Tone.purple, Icons.edit_note_rounded),
    CalendarKind.holiday => ('Holiday', Tone.success, Icons.beach_access_outlined),
  };

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Academic calendar',
    fallbackRoute: RoutePaths.more,
    body: Column(
      children: [
        const ChildSwitcher(),
        Expanded(
          child: ChildDataView<SchoolYearBloc, SchoolYear>(
            create: () => getIt<SchoolYearBloc>(),
            isEmpty: (d) => d.calendar.isEmpty,
            emptyTitle: 'No calendar yet',
            emptyHint: 'Terms, exams and holidays will appear here once the school sets their dates.',
            emptyIcon: Icons.calendar_month_outlined,
            builder: (context, data, child) {
              final cal = data.calendar;
              final now = dateOnly((clock ?? DateTime.now)());
              final term = cal.termOn(now);
              final holiday = cal.holidayOn(now);
              final coming = [for (final e in cal.all) if (e.kind != CalendarKind.term && !e.end.isBefore(now)) e];
              final past = [for (final e in cal.all.reversed) if (e.kind != CalendarKind.term && e.end.isBefore(now)) e];
              final nextHoliday = coming.where((e) => e.kind == CalendarKind.holiday).firstOrNull;
              final nextExam = coming.where((e) => e.kind == CalendarKind.exam).firstOrNull;
              String away(CalendarEntry? e) => e == null ? '—' : (e.covers(now) ? 'Now' : daysAwayLine(e.start, now));
              return ListView(
                key: const Key('academic-calendar-list'),
                padding: academicListPadding(),
                children: [
                  AcademicHero(
                    eyebrow: holiday != null ? 'Holiday today · ${holiday.name}' : (cal.isWeeklyOff(now) ? 'Weekly off today' : 'Working day today'),
                    value: term?.name ?? 'Between terms',
                    valueKey: const Key('current-term'),
                    label: term == null ? 'No term is running today' : '${fmtShort(term.start)} – ${fmtShort(term.end)} · ${term.end.difference(now).inDays} days left',
                    stats: [(away(nextExam), 'Next exam'), (away(nextHoliday), 'Next holiday')],
                  ),
                  SizedBox(height: 10.h),
                  TitledCard(
                    title: 'Weekly off',
                    child: Text(cal.offLine.isEmpty ? 'Every day is a working day.' : cal.offLine, key: const Key('weekly-off'), style: T.small),
                  ),
                  if (cal.terms.isNotEmpty)
                    TitledCard(
                      title: 'Terms',
                      child: Column(
                        children: [for (final (i, t) in cal.terms.indexed) ...[if (i > 0) Divider(height: 16.h, color: C.border), _EntryRow(t, now: now, look: _look(t.kind))]],
                      ),
                    ),
                  if (coming.isNotEmpty) GroupLabel('Coming up', count: coming.length),
                  for (final e in coming) _EntryCard(e, now: now, look: _look(e.kind)),
                  if (past.isNotEmpty) GroupLabel('Earlier this year', count: past.length),
                  for (final e in past) _EntryCard(e, now: now, look: _look(e.kind)),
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

class _EntryCard extends StatelessWidget {
  const _EntryCard(this.e, {required this.now, required this.look});
  final CalendarEntry e;
  final DateTime now;
  final (String, Tone, IconData) look;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 10.h),
    child: AppCard(radius: R.xl, padding: EdgeInsets.all(14.r), child: _EntryRow(e, now: now, look: look)),
  );
}

class _EntryRow extends StatelessWidget {
  const _EntryRow(this.e, {required this.now, required this.look});
  final CalendarEntry e;
  final DateTime now;
  final (String, Tone, IconData) look;

  @override
  Widget build(BuildContext context) {
    final over = e.end.isBefore(now), on = e.covers(now);
    return Semantics(
      label: '${look.$1} ${e.name}',
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          DateBlock(date: e.start, tone: over ? Tone.neutral : look.$2),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(e.name, style: T.bodyStrong.copyWith(fontSize: 15.sp), maxLines: 2, overflow: TextOverflow.ellipsis),
                SizedBox(height: 2.h),
                Text(entryDatesLine(e), style: T.small),
                SizedBox(height: 8.h),
                Wrap(
                  spacing: 6.w,
                  runSpacing: 6.h,
                  children: [
                    Pill(e.note.isEmpty ? look.$1 : '${look.$1} · ${e.note}', tone: over ? Tone.neutral : look.$2, icon: look.$3),
                    if (on) const Pill('Now', tone: Tone.danger, dot: true) else if (!over) Pill(daysAwayLine(e.start, now), tone: Tone.neutral),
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
