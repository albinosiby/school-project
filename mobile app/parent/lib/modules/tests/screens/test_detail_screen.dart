import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../bloc/take_test_bloc.dart';
import '../bloc/tests_bloc.dart';
import '../models/test_models.dart';
import '../repositories/test_repository_interface.dart';
import 'tests_screen.dart';

/// Test seam: the timer's clock and tick stream (tests drive the countdown).
DateTime Function()? takeTestClock;
Stream<void> Function()? takeTestTicker;

/// One online test: its details, then (while live) the answer sheet with a countdown, or the score once results are out.
class TestDetailScreen extends StatelessWidget {
  const TestDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => DetailScaffold(
        title: 'Online test',
        fallbackRoute: RoutePaths.tests,
        body: ColoredBox(
          color: C.surface,
          child: ChildDataView<TestsBloc, List<ChildTest>>(
            create: () => getIt<TestsBloc>(),
            refreshable: false,
            builder: (context, data, child) {
              final t = data.where((x) => x.id == id).firstOrNull;
              if (t == null) {
                return Center(
                  child: AppEmptyState('Test not found', hint: 'It may belong to your other child. Switch child on the tests list.', icon: Icons.search_off_rounded),
                );
              }
              return _TestDetail(key: ValueKey('${child.id}_$id'), t: t, childId: child.id);
            },
          ),
        ),
      );
}

class _TestDetail extends StatefulWidget {
  const _TestDetail({super.key, required this.t, required this.childId});
  final ChildTest t;
  final String childId;
  @override
  State<_TestDetail> createState() => _TestDetailState();
}

class _TestDetailState extends State<_TestDetail> {
  bool _taking = false;

  @override
  Widget build(BuildContext context) {
    final t = widget.t;
    final now = (takeTestClock ?? DateTime.now)();
    if (_taking) {
      return BlocProvider(
        create: (_) => TakeTestBloc(getIt<ITestRepository>(), test: t, childId: widget.childId, clock: takeTestClock, ticker: takeTestTicker?.call()),
        child: _TakeTest(t: t),
      );
    }
    final phase = t.phaseAt(now);
    final (label, tone) = testPill(t, now);
    return ListView(padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 32.h), children: [
      AppSurfaceCard(
        hero: true,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Flexible(child: AppTagChip(t.subject.isEmpty ? t.type : t.subject, icon: Icons.quiz_outlined)),
            SizedBox(width: 8.w),
            Pill(label, tone: tone, dot: true),
          ]),
          SizedBox(height: 12.h),
          Text(t.title, style: T.h1),
          SizedBox(height: 6.h),
          Text(testWhenLine(t), style: T.small),
          SizedBox(height: 14.h),
          Row(children: [
            Expanded(child: AppMetricBox(icon: Icons.help_outline_rounded, value: '${t.questions.length}', label: 'Questions')),
            SizedBox(width: 8.w),
            Expanded(child: AppMetricBox(icon: Icons.star_outline_rounded, value: '${t.totalMarks}', label: 'Marks')),
            SizedBox(width: 8.w),
            Expanded(child: AppMetricBox(icon: Icons.timer_outlined, value: '${t.duration}', label: 'Minutes')),
          ]),
        ]),
      ),
      SizedBox(height: 16.h),
      switch (phase) {
        TestPhase.upcoming => _Note(Icons.schedule_rounded, 'The test opens when the teacher starts it. You will get a notification.'),
        TestPhase.timeUp => _Note(Icons.timer_off_outlined, 'The time for this test is over.'),
        TestPhase.submitted => _Note(Icons.check_circle_outline_rounded, 'Answers submitted. The score appears here when the teacher publishes the results.'),
        TestPhase.ended => t.score == null
            ? _Note(Icons.info_outline_rounded, t.submitted ? 'The teacher has ended the test.' : 'This test was not taken.')
            : _Score(t: t),
        TestPhase.open => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _Note(Icons.timer_outlined,
                'The test is live. Once started, the timer shows ${_clock(t.remainingAt(now))} left; answers are submitted automatically when it reaches zero. You can submit only once.'),
            SizedBox(height: 12.h),
            AppButton('Start test', icon: Icons.play_arrow_rounded, onPressed: () => setState(() => _taking = true)),
          ]),
      },
    ]);
  }
}

String _clock(Duration d) => '${d.inMinutes.toString().padLeft(2, '0')}:${(d.inSeconds % 60).toString().padLeft(2, '0')}';

class _Note extends StatelessWidget {
  const _Note(this.icon, this.text);
  final IconData icon;
  final String text;
  @override
  Widget build(BuildContext context) => AppSurfaceCard(
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(icon, size: 20.r, color: C.primary),
          SizedBox(width: 10.w),
          Expanded(child: Text(text, style: T.body)),
        ]),
      );
}

class _Score extends StatelessWidget {
  const _Score({required this.t});
  final ChildTest t;
  @override
  Widget build(BuildContext context) {
    final s = t.score!;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      AppSurfaceCard(
        semanticLabel: 'Score',
        child: Row(children: [
          Expanded(child: AppMetricBox(icon: Icons.emoji_events_outlined, value: '${s.score}/${s.total}', label: 'Score', tone: Tone.success)),
          SizedBox(width: 8.w),
          Expanded(child: AppMetricBox(icon: Icons.percent_rounded, value: '${s.percent}%', label: 'Percentage')),
        ]),
      ),
      if (s.pending > 0) ...[
        SizedBox(height: 8.h),
        _Note(Icons.edit_note_rounded, '${s.pending} answer${s.pending == 1 ? '' : 's'} still being marked by the teacher.'),
      ],
      SizedBox(height: 12.h),
      for (var i = 0; i < t.questions.length; i++)
        Padding(
          padding: EdgeInsets.only(bottom: 8.h),
          child: AppSurfaceCard(
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: Text('Q${i + 1}. ${t.questions[i].prompt}', style: T.body)),
              SizedBox(width: 8.w),
              Text(s.marks[t.questions[i].id] == null ? 'Marking' : '${s.marks[t.questions[i].id]}/${t.questions[i].marks}', style: T.bodyStrong),
            ]),
          ),
        ),
    ]);
  }
}

class _TakeTest extends StatelessWidget {
  const _TakeTest({required this.t});
  final ChildTest t;

  Future<void> _submit(BuildContext context) async {
    final bloc = context.read<TakeTestBloc>();
    final left = t.questions.length - bloc.state.answers.length;
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Submit answers?',
      message: left > 0 ? '$left question${left == 1 ? ' is' : 's are'} not answered. You cannot change answers after submitting.' : 'You cannot change answers after submitting.',
      confirm: 'Submit',
    );
    if (ok) bloc.add(const TakeTestSubmitted());
  }

  @override
  Widget build(BuildContext context) => BlocBuilder<TakeTestBloc, TakeTestState>(builder: (context, st) {
        if (st.done) {
          return ListView(padding: EdgeInsets.fromLTRB(S.page, 24.h, S.page, 32.h), children: [
            AppEmptyState(
              st.auto ? 'Time is up: answers submitted' : 'Answers submitted',
              hint: 'The score appears here when the teacher publishes the results.',
              icon: Icons.check_circle_outline_rounded,
            ),
          ]);
        }
        final low = st.remaining < const Duration(minutes: 2);
        return Column(children: [
          Container(
            key: const Key('test-timer'),
            width: double.infinity,
            padding: EdgeInsets.symmetric(horizontal: S.page, vertical: 10.h),
            color: low ? C.dangerSoft : C.primarySoft,
            child: Row(children: [
              Icon(Icons.timer_outlined, size: 18.r, color: low ? C.danger : C.primary),
              SizedBox(width: 8.w),
              Text('${_clock(st.remaining)} left', style: T.bodyStrong.copyWith(color: low ? C.danger : C.primary)),
              const Spacer(),
              Text('${st.answers.length}/${t.questions.length} answered', style: T.small),
            ]),
          ),
          Expanded(
            child: ListView(padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 24.h), children: [
              for (var i = 0; i < t.questions.length; i++) _QuestionCard(q: t.questions[i], n: i + 1, answer: st.answers[t.questions[i].id]),
              if (st.error != null) ...[
                Text(st.error!, style: T.body.copyWith(color: C.danger)),
                SizedBox(height: 8.h),
              ],
              AppButton(st.status == TakeStatus.failed ? 'Try again' : 'Submit answers', icon: Icons.send_rounded, busy: st.busy,
                  onPressed: st.busy ? null : () => _submit(context)),
            ]),
          ),
        ]);
      });
}

class _QuestionCard extends StatelessWidget {
  const _QuestionCard({required this.q, required this.n, this.answer});
  final TestItem q;
  final int n;
  final Object? answer;

  @override
  Widget build(BuildContext context) {
    final bloc = context.read<TakeTestBloc>();
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: AppSurfaceCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Q$n. ${q.prompt}', style: T.bodyStrong),
          Text('${q.marks} mark${q.marks == 1 ? '' : 's'}', style: T.small),
          SizedBox(height: 8.h),
          if (q.typed)
            TextFormField(
              key: Key('answer-${q.id}'),
              initialValue: answer is String ? answer as String : '',
              minLines: 2,
              maxLines: 6,
              maxLength: 2000,
              decoration: const InputDecoration(hintText: 'Type the answer', border: OutlineInputBorder()),
              onChanged: (v) => bloc.add(TakeTestAnswered(q.id, v)),
            )
          else
            for (var o = 0; o < q.options.length; o++)
              InkWell(
                key: Key('option-${q.id}-$o'),
                borderRadius: BorderRadius.circular(R.md),
                onTap: () => bloc.add(TakeTestAnswered(q.id, o)),
                child: Container(
                  margin: EdgeInsets.only(bottom: 6.h),
                  padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                  decoration: BoxDecoration(
                    color: answer == o ? C.primarySoft : C.bg,
                    borderRadius: BorderRadius.circular(R.md),
                    border: Border.all(color: answer == o ? C.primary : C.border),
                  ),
                  child: Row(children: [
                    Icon(answer == o ? Icons.radio_button_checked : Icons.radio_button_unchecked, size: 18.r, color: answer == o ? C.primary : C.slate),
                    SizedBox(width: 10.w),
                    Expanded(child: Text('${String.fromCharCode(65 + o)}. ${q.options[o]}', style: T.body)),
                  ]),
                ),
              ),
        ]),
      ),
    );
  }
}
