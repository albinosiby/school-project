import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../bloc/online_tests_bloc.dart';
import '../bloc/online_tests_events.dart';
import '../bloc/online_tests_states.dart';
import '../models/online_test_models.dart';
import 'widgets/lessons_common.dart';

/// A live or completed test's answer sheets (`ts_test_results`, graded by functions/onlineTests.js): the score of each
/// student and, per question, the answer with its marks. Short answers are marked here (0..the question's marks).
class TestResultsScreen extends StatelessWidget {
  const TestResultsScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => BlocProvider(
        create: (_) => getIt<OnlineTestsBloc>()..add(const OnlineTestsLoadRequested()),
        child: BlocListener<OnlineTestsBloc, OnlineTestsState>(
          listenWhen: (a, b) => a.notice != b.notice && b.notice != null,
          listener: (context, s) => handleNotice(context, s.notice!),
          child: BlocBuilder<OnlineTestsBloc, OnlineTestsState>(builder: (context, st) {
            final t = st.byId(id);
            final results = st.resultsOf(id);
            final pending = results.fold<int>(0, (a, r) => a + r.pending);
            return DetailScaffold(
              title: 'Test Results',
              subtitle: t == null ? null : '${t.title} • Class ${t.cls}',
              fallbackRoute: RoutePaths.tests,
              body: st.status != OnlineTestsStatus.loaded
                  ? const LessonsLoading()
                  : t == null
                      ? AppEmptyState('Test not found', hint: 'It may have been deleted.', icon: Icons.search_off_rounded)
                      : ListView(padding: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 24.h), children: [
                          _Summary(t: t, results: results, pending: pending),
                          const SectionHeader('Students'),
                          if (results.isEmpty)
                            AppEmptyState('No submissions yet',
                                hint: t.status == 'live' ? 'Answer sheets appear here as students submit.' : null, icon: Icons.assignment_outlined),
                          for (final r in results) _ResultCard(t: t, r: r),
                        ]),
            );
          }),
        ),
      );
}

class _Summary extends StatelessWidget {
  const _Summary({required this.t, required this.results, required this.pending});
  final OnlineTest t;
  final List<TestResult> results;
  final int pending;

  @override
  Widget build(BuildContext context) {
    final s = resultsSummary(results);
    return AppCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          _Fig('Submitted', '${s.submitted}/${t.students}'),
          _Fig('Average', '${s.avg}%'),
          _Fig('Highest', '${s.high}/${t.totalMarks}'),
          _Fig('Lowest', '${s.low}/${t.totalMarks}'),
        ]),
        if (pending > 0) ...[
          SizedBox(height: 10.h),
          Pill('$pending short answer${pending == 1 ? '' : 's'} to mark', tone: Tone.warning, icon: Icons.edit_note_rounded),
        ],
      ]),
    );
  }
}

class _Fig extends StatelessWidget {
  const _Fig(this.l, this.v);
  final String l, v;
  @override
  Widget build(BuildContext context) => Expanded(
        child: Column(children: [
          FittedBox(fit: BoxFit.scaleDown, child: Text(v, style: T.h3, maxLines: 1)),
          Text(l, style: T.small.copyWith(fontSize: 11.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
        ]),
      );
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({required this.t, required this.r});
  final OnlineTest t;
  final TestResult r;

  @override
  Widget build(BuildContext context) => Padding(
        padding: EdgeInsets.only(bottom: 10.h),
        child: AppCard(
          child: Theme(
            data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
            child: ExpansionTile(
              key: Key('result-${r.id}'),
              tilePadding: EdgeInsets.zero,
              childrenPadding: EdgeInsets.zero,
              title: Text(r.name.isEmpty ? r.studentId : r.name, style: T.bodyStrong),
              subtitle: Text('Roll ${r.roll ?? '—'} • ${r.percent}%${r.pending > 0 ? ' • ${r.pending} to mark' : ''}', style: T.small),
              trailing: Text('${r.score}/${r.total}', style: T.h3),
              children: [
                for (var i = 0; i < t.questions.length; i++) _Answer(t: t, r: r, q: t.questions[i], n: i + 1),
              ],
            ),
          ),
        ),
      );
}

class _Answer extends StatelessWidget {
  const _Answer({required this.t, required this.r, required this.q, required this.n});
  final OnlineTest t;
  final TestResult r;
  final TestQuestion q;
  final int n;

  @override
  Widget build(BuildContext context) {
    final answered = r.answers[q.id] != null;
    final toMark = !autoGraded(q) && answered;
    return Container(
      width: double.infinity,
      margin: EdgeInsets.only(bottom: 8.h),
      padding: EdgeInsets.all(10.r),
      decoration: BoxDecoration(color: C.panel, borderRadius: BorderRadius.circular(R.md), border: Border.all(color: C.panelBorder)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Q$n. ${q.prompt}  [${q.marks}]', style: T.bodyStrong),
        SizedBox(height: 4.h),
        Text(r.answerText(q), style: T.body),
        SizedBox(height: 6.h),
        if (!toMark)
          Text('${r.marks[q.id] ?? 0}/${q.marks} marks${autoGraded(q) ? ' • auto-graded' : ''}', style: T.small)
        else
          Wrap(spacing: 6.w, runSpacing: 6.h, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Text(r.manual[q.id] == null ? 'Marks (not marked yet):' : 'Marks:', style: T.small),
            for (var m = 0; m <= q.marks; m++)
              ChoiceChip(
                key: Key('mark-${r.id}-${q.id}-$m'),
                label: Text('$m'),
                selected: r.manual[q.id] == m,
                onSelected: (_) => context.read<OnlineTestsBloc>().add(OnlineTestAnswerMarked(r, q.id, m)),
              ),
          ]),
      ]),
    );
  }
}
