import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../bloc/marks_bloc.dart';
import '../models/marks_models.dart';

Tone gradeTone(double percent) => percent >= 80
    ? Tone.success
    : (percent >= 60
          ? Tone.brand
          : (percent >= 40 ? Tone.warning : Tone.danger));

/// Short axis label for a subject ("Mathematics" -> "Math").
String subjectShort(String s) => s.length <= 5 ? s : s.substring(0, 4);

/// A short exam name for chart labels ("Unit Test 2" -> "UT 2", "Mid-Term Exam" -> "Mid-Term").
String examShort(String name) {
  final words = name.split(RegExp(r'\s+')).where((w) => w.isNotEmpty && !RegExp(r'^exam(ination)?s?$', caseSensitive: false).hasMatch(w)).toList();
  final short = words.join(' ');
  if (short.length <= 9) return short.isEmpty ? name : short;
  final nums = words.where((w) => RegExp(r'^\d+$').hasMatch(w));
  final initials = words.where((w) => !RegExp(r'^\d+$').hasMatch(w)).map((w) => w[0].toUpperCase()).join();
  return [initials, ...nums].join(' ');
}

/// Marks section of the Academics tab: the latest result, progress across exams, the subject breakdown
/// (latest mark, change since the previous exam) and every exam with its report card.
class MarksList extends StatelessWidget {
  const MarksList({super.key});

  @override
  Widget build(BuildContext context) => ChildDataView<MarksBloc, List<ExamResult>>(
    create: () => getIt<MarksBloc>(),
    isEmpty: (d) => d.isEmpty,
    emptyTitle: 'No exams yet',
    emptyHint: 'Exam results will appear here once published.',
    emptyIcon: Icons.grading_outlined,
    builder: (context, data, child) {
      final sorted = [...data]..sort((a, b) => b.date.compareTo(a.date));
      final published = sorted.where((e) => e.published).toList();
      final latest = published.isEmpty ? null : published.first;
      final previous = published.length > 1 ? published[1] : null;
      final chrono = published.reversed.toList();
      final shown = chrono.length > 6 ? chrono.sublist(chrono.length - 6) : chrono;
      return ListView(
        key: const Key('section-list'),
        padding: academicListPadding(),
        children: [
          if (latest != null)
            AcademicHero(
              eyebrow: 'Latest result • ${latest.name}',
              value: '${latest.percent.toStringAsFixed(1)}%',
              valueKey: const Key('latest-percent'),
              label: 'Grade ${latest.grade}',
              action: 'Report',
              onAction: () => context.push(RoutePaths.marks(latest.id)),
              onTap: () => context.push(RoutePaths.marks(latest.id)),
              stats: [
                (latest.rank == null ? '—' : '#${latest.rank}', latest.classSize == null ? 'Class rank' : 'of ${latest.classSize}'),
                (latest.obtained.toStringAsFixed(0), 'of ${latest.max.toStringAsFixed(0)} marks'),
                (
                  previous == null ? '—' : _delta(latest.percent - previous.percent),
                  previous == null ? 'First exam' : 'vs ${examShort(previous.name)}',
                ),
              ],
            )
          else
            AppCard(
              radius: R.xl,
              child: AppEmptyState('Results awaited', hint: 'No exam results have been published yet.', icon: Icons.hourglass_top_rounded),
            ),
          SizedBox(height: 12.h),
          if (shown.length > 1)
            TitledCard(
              title: 'Progress across exams',
              trailing: Text('${published.length} exams', style: T.small),
              child: AppBarChart(
                key: const Key('marks-progress'),
                values: [for (final e in shown) e.percent],
                labels: [for (final e in shown) examShort(e.name)],
                target: 75,
                lowIndex: _lowest(shown),
                highIndex: _highest(shown),
                height: 150,
              ),
            ),
          if (latest != null && latest.subjects.isNotEmpty)
            TitledCard(
              title: 'Subject breakdown',
              trailing: Flexible(child: Text(latest.name, style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis)),
              child: Column(
                children: [
                  for (final m in latest.subjects)
                    _SubjectRow(
                      mark: m,
                      previous: previous?.subjects.where((x) => x.subject == m.subject && !x.excluded).firstOrNull,
                      history: [
                        for (final e in chrono)
                          if (e.subjects.where((x) => x.subject == m.subject && !x.excluded).firstOrNull case final x?) x.percent,
                      ],
                    ),
                ],
              ),
            ),
          GroupLabel('Exams & report cards', count: sorted.length),
          for (final e in sorted) _ExamCard(e, key: Key('exam-${e.id}')),
          academicListEnd(),
        ],
      );
    },
  );

  static String _delta(double d) => '${d >= 0 ? '+' : '−'}${d.abs().toStringAsFixed(1)}';

  static int? _lowest(List<ExamResult> s) => _extreme(s, low: true);
  static int? _highest(List<ExamResult> s) => _extreme(s, low: false);
  static int? _extreme(List<ExamResult> s, {required bool low}) {
    if (s.length < 2) return null;
    var idx = 0;
    for (var i = 1; i < s.length; i++) {
      if (low ? s[i].percent < s[idx].percent : s[i].percent > s[idx].percent) idx = i;
    }
    return idx;
  }
}

/// A subject's latest mark with a bar, the change since the previous exam and a small trend of every exam.
class _SubjectRow extends StatelessWidget {
  const _SubjectRow({required this.mark, required this.previous, required this.history});
  final SubjectMark mark;
  final SubjectMark? previous;
  final List<double> history;

  @override
  Widget build(BuildContext context) {
    final graded = mark.excluded;
    final tone = gradeTone(mark.percent);
    final change = previous == null || graded ? null : mark.percent - previous!.percent;
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 6.h),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(mark.subject, style: T.bodyStrong.copyWith(fontSize: 13.5.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
              if (change != null && change.abs() >= .5) ...[
                Icon(
                  change > 0 ? Icons.trending_up_rounded : Icons.trending_down_rounded,
                  size: 16.r,
                  color: change > 0 ? C.successDark : C.danger,
                ),
                SizedBox(width: 2.w),
                Text(
                  '${change > 0 ? '+' : '−'}${change.abs().toStringAsFixed(0)}',
                  style: T.small.copyWith(fontSize: 11.sp, color: change > 0 ? C.successDark : C.danger, fontWeight: FontWeight.w700),
                ),
                SizedBox(width: 8.w),
              ],
              Text(
                graded ? mark.grade : '${mark.obtained.toStringAsFixed(0)}/${mark.max.toStringAsFixed(0)}',
                style: T.bodyStrong.copyWith(color: graded ? C.ink : (mark.percent < 40 ? C.danger : C.ink)),
              ),
              SizedBox(width: 8.w),
              Pill(mark.status == 'Present' ? mark.grade : mark.status, tone: graded ? Tone.neutral : tone),
            ],
          ),
          if (!graded) ...[
            SizedBox(height: 6.h),
            Row(
              children: [
                Expanded(child: AppProgress(mark.percent / 100, tone: tone == Tone.brand ? Tone.brand : tone, height: 6)),
                if (history.length > 2) ...[
                  SizedBox(width: 10.w),
                  _Spark(history),
                ],
              ],
            ),
          ],
        ],
      ),
    );
  }
}

/// Tiny bars of a subject's percent in each exam (oldest first).
class _Spark extends StatelessWidget {
  const _Spark(this.values);
  final List<double> values;

  @override
  Widget build(BuildContext context) {
    final shown = values.length > 6 ? values.sublist(values.length - 6) : values;
    return Semantics(
      label: 'Trend ${shown.map((v) => v.round()).join(', ')} percent',
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          for (var i = 0; i < shown.length; i++)
            Container(
              width: 5.w,
              height: (4 + shown[i].clamp(0, 100) / 100 * 14).h,
              margin: EdgeInsets.only(left: 2.w),
              decoration: BoxDecoration(
                color: i == shown.length - 1 ? C.primary : C.primary.withValues(alpha: .3),
                borderRadius: BorderRadius.circular(2.r),
              ),
            ),
        ],
      ),
    );
  }
}

class _ExamCard extends StatelessWidget {
  const _ExamCard(this.e, {super.key});
  final ExamResult e;

  @override
  Widget build(BuildContext context) {
    final tone = e.published ? gradeTone(e.percent) : Tone.neutral;
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        onTap: e.published
            ? () => context.push(RoutePaths.marks(e.id))
            : () => AppDialogs.showSnackBar(context, message: '${e.name} results will be published after ${fmtDate(e.date)}.'),
        child: Row(
          children: [
            DateBlock(date: e.date, tone: e.published ? Tone.brand : Tone.neutral),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(e.name, style: T.bodyStrong.copyWith(fontSize: 15.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
                  SizedBox(height: 2.h),
                  Text(
                    e.published
                        ? '${e.obtained.toStringAsFixed(0)} / ${e.max.toStringAsFixed(0)} marks${e.rank != null ? ' • Rank ${e.rank}/${e.classSize}' : ''}'
                        : 'Scheduled ${fmtDate(e.date, year: true)}',
                    style: T.small,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  SizedBox(height: 6.h),
                  e.published ? Pill('Grade ${e.grade}', tone: tone) : const Pill('Results awaited', tone: Tone.neutral),
                ],
              ),
            ),
            if (e.published)
              AppStatRing(
                value: e.percent / 100,
                label: '${e.percent.toStringAsFixed(0)}%',
                size: 48,
                stroke: 4,
                color: toneColors(tone).fg,
              )
            else
              Icon(Icons.hourglass_top_rounded, color: C.muted, size: 22.r),
          ],
        ),
      ),
    );
  }
}
