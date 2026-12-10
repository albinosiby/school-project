import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../bloc/engage_notice.dart';
import '../bloc/school_year_bloc.dart';
import '../models/school_year_models.dart';
import 'widgets/engage_widgets.dart';
import 'widgets/year_month_grid.dart';

/// More > Exams & Calendar: the published exam timetable of the teacher's classes (day, time) and the academic
/// calendar of the grades they teach (terms, exams, holidays, weekly off days).
class SchoolYearScreen extends StatelessWidget {
  const SchoolYearScreen({super.key, this.tab = 0});

  /// 0 = exam timetable, 1 = academic calendar.
  final int tab;
  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<SchoolYearBloc>()..add(const SchoolYearLoadRequested()),
    child: _SchoolYearView(tab),
  );
}

class _SchoolYearView extends StatefulWidget {
  const _SchoolYearView(this.tab);
  final int tab;
  @override
  State<_SchoolYearView> createState() => _SchoolYearViewState();
}

class _SchoolYearViewState extends State<_SchoolYearView> {
  late int tab = widget.tab;
  late DateTime month = DateTime(DateTime.now().year, DateTime.now().month);
  String picked = todayIso();

  @override
  Widget build(BuildContext context) {
    final st = context.watch<SchoolYearBloc>().state;
    if (st.status != EngageStatus.loaded) {
      return DetailScaffold(
        title: 'Exams & Calendar',
        fallbackRoute: '/more',
        body: EngageStatusBody(status: st.status, error: st.error, onRetry: () => context.read<SchoolYearBloc>().add(const SchoolYearLoadRequested())),
      );
    }
    final today = todayIso();
    final papers = st.papers;
    final left = [for (final p in papers) if (!p.called && p.date.compareTo(today) >= 0) p];
    return DetailScaffold(
      title: 'Exams & Calendar',
      fallbackRoute: '/more',
      body: ListView(
        key: const Key('school-year-list'),
        padding: EdgeInsets.all(S.page),
        children: [
          IdxChips(items: ['Exam timetable (${left.length})', 'Academic calendar'], index: tab, onChanged: (i) => setState(() => tab = i)),
          SizedBox(height: 14.h),
          if (tab == 0) ..._timetable(papers, today) else ..._calendar(st, today),
        ],
      ),
    );
  }

  List<Widget> _timetable(List<YearRow> papers, String today) {
    if (papers.isEmpty) return const [AppEmptyState('No exam timetable yet', hint: 'Published exam papers of your classes appear here.', icon: Icons.event_note_outlined)];
    final coming = [for (final p in papers) if (p.date.compareTo(today) >= 0) p];
    final past = [for (final p in papers.reversed) if (p.date.compareTo(today) < 0) p];
    return [
      if (coming.isNotEmpty) _Label('Coming up', coming.length),
      for (final p in coming) _PaperCard(p, today: today),
      if (past.isNotEmpty) _Label('Over', past.length),
      for (final p in past) _PaperCard(p, today: today),
    ];
  }

  List<Widget> _calendar(SchoolYearState st, String today) {
    if (st.terms.isEmpty && st.events.isEmpty && st.offs.isEmpty) {
      return const [AppEmptyState('No calendar yet', hint: 'Terms, exams and holidays appear once the school sets their dates.', icon: Icons.calendar_month_outlined)];
    }
    final coming = [for (final e in st.events) if (e.lastDay.compareTo(today) >= 0) e];
    final past = [for (final e in st.events.reversed) if (e.lastDay.compareTo(today) < 0) e];
    final onDay = st.on(picked);
    return [
      YearMonthGrid(
        month: month,
        picked: picked,
        today: today,
        rowsOn: st.on,
        onMonth: (m) => setState(() => month = m),
        onPick: (d) => setState(() => picked = d),
      ),
      SizedBox(height: 12.h),
      _Label(fmtDate(picked, year: true), onDay.where((r) => !r.isOff).length),
      if (onDay.isEmpty)
        Padding(
          padding: EdgeInsets.fromLTRB(2.w, 0, 2.w, 10.h),
          child: Text('Working day. Nothing else is set for this day.', style: T.small),
        ),
      for (final r in onDay)
        if (r.isPaper)
          _PaperCard(r, today: today)
        else if (r.isOff)
          Padding(
            padding: EdgeInsets.fromLTRB(2.w, 0, 2.w, 10.h),
            child: Pill(st.offs.length > 1 ? 'Weekly off · ${r.name}' : 'Weekly off', tone: Tone.neutral, icon: Icons.weekend_outlined),
          )
        else
          _EntryCard(r, today: today, edge: r.kind != 'term' ? '' : (r.day == picked ? 'starts' : 'ends')),
      SizedBox(height: 6.h),
      if (st.offs.isNotEmpty)
        AppCard(
          radius: R.lg,
          padding: EdgeInsets.all(12.r),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Weekly off', style: T.bodyStrong),
              for (final o in st.offs)
                Padding(
                  padding: EdgeInsets.only(top: 4.h),
                  child: Text(st.offs.length > 1 ? '${o.name}: ${o.line}' : o.line, style: T.small),
                ),
            ],
          ),
        ),
      SizedBox(height: 10.h),
      if (st.terms.isNotEmpty) _Label('Terms', st.terms.length),
      for (final t in st.terms) _EntryCard(t, today: today),
      if (coming.isNotEmpty) _Label('Coming up', coming.length),
      for (final e in coming) _EntryCard(e, today: today),
      if (past.isNotEmpty) _Label('Earlier this year', past.length),
      for (final e in past) _EntryCard(e, today: today),
    ];
  }
}

class _Label extends StatelessWidget {
  const _Label(this.text, this.count);
  final String text;
  final int count;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 8.h, 2.w, 8.h),
    child: Text('${text.toUpperCase()}  $count', style: T.smallStrong.copyWith(color: C.slate, fontSize: 11.sp, letterSpacing: .6)),
  );
}

class _PaperCard extends StatelessWidget {
  const _PaperCard(this.p, {required this.today});
  final YearRow p;
  final String today;

  @override
  Widget build(BuildContext context) {
    final isToday = p.date == today, over = p.date.compareTo(today) < 0;
    final time = p.start.isEmpty ? '' : [fmtTime(p.start), if (p.end.isNotEmpty) fmtTime(p.end)].join(' – ');
    return Padding(
      key: ValueKey('paper-${p.id}'),
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.lg,
        padding: EdgeInsets.all(12.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${p.exam} • Class ${p.cls}'.toUpperCase(), style: T.small.copyWith(fontSize: 10.sp, color: C.slate, letterSpacing: .4), maxLines: 1, overflow: TextOverflow.ellipsis),
            SizedBox(height: 2.h),
            Text(p.subject, style: T.bodyStrong.copyWith(decoration: p.status == 'Cancelled' ? TextDecoration.lineThrough : null)),
            SizedBox(height: 2.h),
            Text([fmtDate(p.date), if (time.isNotEmpty) time].join(' · '), style: T.small),
            SizedBox(height: 8.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                if (p.called) Pill(p.status, tone: Tone.warning, dot: true) else if (isToday) const Pill('Today', tone: Tone.danger, dot: true) else if (over) const Pill('Done', tone: Tone.neutral),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _EntryCard extends StatelessWidget {
  const _EntryCard(this.e, {required this.today, this.edge = ''});
  final YearRow e;
  final String today;

  /// "starts" / "ends" when the card stands for the first or last day of a term in the day view.
  final String edge;

  @override
  Widget build(BuildContext context) {
    final (label, tone, icon) = switch (e.kind) {
      'term' => ('Term', Tone.brand, Icons.flag_outlined),
      'exam' => ('Exam', Tone.purple, Icons.edit_note_rounded),
      'event' => ('Event', Tone.warning, Icons.event_outlined),
      _ => ('Holiday', Tone.success, Icons.beach_access_outlined),
    };
    final over = e.lastDay.compareTo(today) < 0, on = e.day.compareTo(today) <= 0 && !over;
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.lg,
        padding: EdgeInsets.all(12.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(edge.isEmpty ? e.name : '${e.name} $edge', style: T.bodyStrong),
            SizedBox(height: 2.h),
            Text(e.days == 1 ? fmtDate(e.day) : '${fmtDate(e.day)} – ${fmtDate(e.lastDay)} · ${e.days} days', style: T.small),
            SizedBox(height: 8.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                Pill(e.note.isEmpty ? label : '$label · ${e.note}', tone: over ? Tone.neutral : tone, icon: icon),
                if (on) const Pill('Now', tone: Tone.danger, dot: true),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
