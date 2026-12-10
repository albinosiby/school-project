import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../family/models/family_models.dart';
import '../bloc/marks_bloc.dart';
import '../models/marks_models.dart';
import '../repositories/marks_repository_interface.dart';
import '../../../utils/services/link_launcher.dart';
import 'marks_list.dart';

/// Report-card style result of one exam.
class MarksDetailScreen extends StatelessWidget {
  const MarksDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => DetailScaffold(
    title: 'Report card',
    subtitle: 'Exam result',
    fallbackRoute: RoutePaths.academicsSection('marks'),
    body: ColoredBox(
      color: C.surface,
      child: ChildDataView<MarksBloc, List<ExamResult>>(
        create: () => getIt<MarksBloc>(),
        builder: (context, data, child) {
          final matches = data.where((e) => e.id == id);
          if (matches.isEmpty)
            return Center(
              child: AppEmptyState(
                'Result not found',
                hint: 'It may belong to your other child.',
                icon: Icons.search_off_rounded,
              ),
            );
          return _ReportCard(exam: matches.first, child: child);
        },
      ),
    ),
  );
}

class _ReportCard extends StatelessWidget {
  const _ReportCard({required this.exam, required this.child});
  final ExamResult exam;
  final Child child;

  Future<void> _download(BuildContext context) async {
    final repository = getIt<IMarksRepository>();
    if (repository is! PublishedReportRepository || exam.reportBatchId == null) {
      AppDialogs.showSnackBar(context, message: 'The school has not published a consolidated PDF report card yet.');
      return;
    }
    try {
      final url = await (repository as PublishedReportRepository).reportLink(child.id, exam.reportBatchId!);
      final opened = await getIt<LinkLauncher>().open(url);
      if (!opened && context.mounted) AppDialogs.showSnackBar(context, message: 'Could not open the PDF viewer. Try again.');
    } catch (_) {
      if (context.mounted) AppDialogs.showSnackBar(context, message: 'Could not download the report card. Check your connection and try again.');
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!exam.published)
      return Center(
        child: AppEmptyState(
          'Results awaited',
          hint: '${exam.name} is on ${fmtDate(exam.date, year: true)}.',
          icon: Icons.hourglass_top_rounded,
        ),
      );
    final tone = gradeTone(exam.percent);
    final best = [...exam.subjects]
      ..sort((a, b) => b.percent.compareTo(a.percent));
    return ListView(
      key: const Key('section-list'),
      padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 24.h),
      children: [
        AppSurfaceCard(
          hero: true,
          child: Column(
            children: [
              Row(
                children: [
                  Avatar(child.name, size: 52),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppEyebrow(exam.name),
                        SizedBox(height: 4.h),
                        Text(
                          child.name,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.h1.copyWith(color: C.onSurface),
                        ),
                        Text(
                          'Class ${child.className} • Roll #${child.rollNo} • ${child.admissionNo}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.small.copyWith(color: C.onSurfaceVariant),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              SizedBox(height: 16.h),
              Row(
                children: [
                  AppStatRing(
                    value: exam.percent / 100,
                    label: !exam.complete || exam.numericSubjects.isEmpty ? '—' : '${exam.percent.toStringAsFixed(0)}%',
                    size: 76,
                    stroke: 7,
                    color: toneColors(tone).fg,
                  ),
                  SizedBox(width: 16.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          exam.numericSubjects.isEmpty ? 'Grade-only assessment' : !exam.complete ? 'Result incomplete' : '${exam.obtained.toStringAsFixed(0)} / ${exam.max.toStringAsFixed(0)}',
                          key: const Key('exam-total'),
                          style: T.title.copyWith(color: C.onSurface),
                        ),
                        SizedBox(height: 6.h),
                        Wrap(
                          spacing: 8.w,
                          runSpacing: 6.h,
                          children: [
                            Pill('Grade ${exam.grade}', tone: tone),
                            if (exam.rank != null)
                              Pill(
                                'Rank ${exam.rank}/${exam.classSize}',
                                tone: Tone.purple,
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              if (best.length >= 2) ...[
                SizedBox(height: 14.h),
                Row(
                  children: [
                    Expanded(
                      child: AppMetricBox(
                        icon: Icons.trending_up_rounded,
                        value: best.first.subject,
                        label: 'Strongest subject',
                        tone: Tone.success,
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: AppMetricBox(
                        icon: Icons.flag_outlined,
                        value: best.last.subject,
                        label: 'Needs practice',
                        tone: Tone.warning,
                      ),
                    ),
                  ],
                ),
              ],
            ],
          ),
        ),
        AcademicSectionTitle(
          'Subject-wise marks',
          icon: Icons.menu_book_rounded,
          caption: '${exam.subjects.length} subjects',
        ),
        AppSurfaceCard(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 6.h),
          child: Column(
            children: [
              for (var i = 0; i < exam.subjects.length; i++) ...[
                if (i > 0) const Divider(height: 1, color: C.outline),
                _SubjectRow(mark: exam.subjects[i]),
              ],
            ],
          ),
        ),
        if (exam.remarks != null) ...[
          const AcademicSectionTitle(
            'Class teacher remarks',
            icon: Icons.rate_review_outlined,
          ),
          AppEntryCard(
            icon: Icons.person_outline_rounded,
            title: child.classTeacher,
            meta: 'Class teacher • ${child.className}',
            body: exam.remarks,
          ),
        ],
        SizedBox(height: 8.h),
        AppButton(
          'Download report card (PDF)',
          icon: Icons.download_rounded,
          onPressed: () => _download(context),
        ),
      ],
    );
  }
}

class _SubjectRow extends StatelessWidget {
  const _SubjectRow({required this.mark});
  final SubjectMark mark;

  @override
  Widget build(BuildContext context) {
    final tone = gradeTone(mark.percent);
    return Padding(
      padding: EdgeInsets.symmetric(vertical: 12.h),
      child: Column(
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  mark.subject,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: T.bodyStrong.copyWith(color: C.onSurface),
                ),
              ),
              Text(
                mark.assessmentMode == 'grade' ? 'Grade only' : mark.incomplete ? mark.grade : '${mark.obtained.toStringAsFixed(0)} / ${mark.max.toStringAsFixed(0)}',
                style: T.bodyStrong.copyWith(color: C.onSurface),
              ),
              SizedBox(width: 10.w),
              SizedBox(
                width: 48.w,
                child: Align(
                  alignment: Alignment.centerRight,
                  child: Pill(mark.grade, tone: tone),
                ),
              ),
            ],
          ),
          SizedBox(height: 8.h),
          if (mark.assessmentMode != 'grade' && !mark.incomplete) AppProgress(mark.percent / 100, tone: tone, height: 6),
          if (mark.questionWise != null)
            Align(
              alignment: Alignment.centerLeft,
              child: InkWell(
                key: ValueKey('question_wise_${mark.subject}'),
                borderRadius: BorderRadius.circular(R.md),
                onTap: () => showQuestionWise(context, mark),
                child: Padding(
                  padding: EdgeInsets.only(top: 8.h, bottom: 2.h),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(Icons.fact_check_outlined, size: 16.r, color: C.primary),
                      SizedBox(width: 6.w),
                      Text(
                        'Question-wise marks · ${mark.questionWise!.attempted} of ${mark.questionWise!.count} attempted',
                        style: T.small.copyWith(color: C.primary, fontWeight: FontWeight.w600),
                      ),
                      Icon(Icons.chevron_right_rounded, size: 18.r, color: C.primary),
                    ],
                  ),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

String _n(double v) => v == v.roundToDouble() ? v.toStringAsFixed(0) : v.toStringAsFixed(1);

/// A subject's marks question by question: each section's score, and every question's score (a dash where it was not
/// attempted; struck through where an extra answer does not count).
Future<void> showQuestionWise(BuildContext context, SubjectMark mark) {
  final q = mark.questionWise!;
  return showAppSheet<void>(
    context,
    title: mark.subject,
    subtitle: '${_n(q.total)} / ${_n(q.max)} · ${q.attempted} of ${q.count} questions attempted',
    useRootNavigator: true,
    builder: (_) => Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final s in q.sections) ...[
          Row(
            children: [
              Expanded(child: Text(s.name, style: T.bodyStrong.copyWith(color: C.onSurface))),
              Text('${_n(s.scored)} / ${_n(s.max)}', style: T.bodyStrong.copyWith(color: C.primary)),
            ],
          ),
          SizedBox(height: 2.h),
          Text(
            '${s.questions.length} question${s.questions.length == 1 ? '' : 's'} × ${_n(s.marksEach)} mark${s.marksEach == 1 ? '' : 's'}'
            '${s.attempt < s.questions.length ? ' · best ${s.attempt} count' : ''} · ${s.attempted} attempted',
            style: T.small,
          ),
          SizedBox(height: 8.h),
          Wrap(
            spacing: 6.w,
            runSpacing: 6.h,
            children: [for (final x in s.questions) _QuestionChip(question: x, max: s.marksEach)],
          ),
          SizedBox(height: 16.h),
        ],
        Text('A dash means the question was not attempted. A crossed-out score is an extra answer that does not count.', style: T.small),
      ],
    ),
  );
}

class _QuestionChip extends StatelessWidget {
  const _QuestionChip({required this.question, required this.max});
  final QuestionMark question;
  final double max;

  @override
  Widget build(BuildContext context) {
    final score = question.score;
    final skipped = score == null, extra = !skipped && !question.counts;
    final full = !skipped && score >= max, zero = !skipped && score == 0;
    final bg = skipped || extra ? C.surfaceLow : full ? C.successSoft : zero ? C.dangerSoft : C.primarySoft;
    final fg = skipped || extra ? C.slate : full ? C.successDark : zero ? C.danger : C.primary;
    return Container(
      width: 58.w,
      padding: EdgeInsets.symmetric(vertical: 6.h),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(R.md)),
      child: Column(
        children: [
          Text('Q${question.number}', style: T.small.copyWith(color: C.slate)),
          Text(
            skipped ? '–' : '${_n(score)}/${_n(max)}',
            style: T.bodyStrong.copyWith(color: fg, decoration: extra ? TextDecoration.lineThrough : null),
          ),
        ],
      ),
    );
  }
}
