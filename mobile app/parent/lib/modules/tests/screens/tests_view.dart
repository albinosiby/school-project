import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../bloc/tests_bloc.dart';
import '../models/test_models.dart';
import 'tests_screen.dart' show testPill, testWhenLine;

/// The selected child's online tests grouped Live now / Upcoming / Done (Academics > Tests and More > Online tests).
class TestsView extends StatelessWidget {
  const TestsView({super.key, this.dockPadding = true});

  /// Leave room for the floating dock under the list (inside the tab shell).
  final bool dockPadding;

  @override
  Widget build(BuildContext context) => ChildDataView<TestsBloc, List<ChildTest>>(
    create: () => getIt<TestsBloc>(),
    isEmpty: (d) => d.isEmpty,
    emptyTitle: 'No online tests',
    emptyHint: 'Tests published by teachers will appear here.',
    emptyIcon: Icons.quiz_outlined,
    builder: (context, data, child) {
      final now = DateTime.now();
      DateTime when(ChildTest t) => t.opensAt ?? DateTime.tryParse(t.date) ?? DateTime(2100);
      final live = [for (final t in data) if (t.phaseAt(now) == TestPhase.open || t.phaseAt(now) == TestPhase.timeUp) t];
      final upcoming = [for (final t in data) if (t.phaseAt(now) == TestPhase.upcoming) t]..sort((a, b) => when(a).compareTo(when(b)));
      final done = [for (final t in data) if (t.phaseAt(now) == TestPhase.submitted || t.phaseAt(now) == TestPhase.ended) t]
        ..sort((a, b) => when(b).compareTo(when(a)));
      final scored = [for (final t in done) if (t.score != null && t.score!.total > 0) t.score!];
      final avg = scored.isEmpty ? null : scored.fold<int>(0, (n, s) => n + s.percent) / scored.length;
      return ListView(
        key: const Key('section-list'),
        padding: academicListPadding(),
        children: [
          AcademicHero(
            eyebrow: 'Online tests',
            value: '${live.length}',
            label: live.length == 1 ? 'test open now' : 'tests open now',
            action: live.isEmpty ? null : 'Open',
            onAction: live.isEmpty ? null : () => context.push(RoutePaths.test(live.first.id)),
            stats: [
              ('${upcoming.length}', 'Upcoming'),
              ('${done.length}', 'Done'),
              (avg == null ? '—' : '${avg.round()}%', 'Average score'),
            ],
          ),
          SizedBox(height: 6.h),
          for (final (label, list, color) in [
            ('Live now', live, C.danger),
            ('Upcoming', upcoming, null),
            ('Done', done, null),
          ])
            if (list.isNotEmpty) ...[
              GroupLabel(label, count: list.length, color: color),
              for (final t in list) _TestCard(t, now: now, key: ValueKey('test-${t.id}')),
            ],
          if (dockPadding) academicListEnd() else SizedBox(height: 24.h),
        ],
      );
    },
  );
}

class _TestCard extends StatelessWidget {
  const _TestCard(this.t, {super.key, required this.now});
  final ChildTest t;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final phase = t.phaseAt(now);
    final (label, tone) = testPill(t, now);
    final live = phase == TestPhase.open;
    final score = t.score;
    final date = t.opensAt ?? DateTime.tryParse(t.date);
    final blockTone = switch (phase) {
      TestPhase.open => Tone.danger,
      TestPhase.timeUp => Tone.warning,
      TestPhase.upcoming => Tone.brand,
      _ => score != null ? Tone.success : Tone.neutral,
    };
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: Semantics(
        label: 'Test ${t.title}',
        child: AppCard(
          radius: R.xl,
          padding: EdgeInsets.all(14.r),
          color: live ? C.dangerSoft.withValues(alpha: .35) : C.bg,
          border: live ? C.danger.withValues(alpha: .35) : C.border,
          onTap: () => context.push(RoutePaths.test(t.id)),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  DateBlock(date: date, tone: blockTone),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          [if (t.subject.isNotEmpty) t.subject, t.type].join(' • ').toUpperCase(),
                          style: T.capsMuted.copyWith(fontSize: 10.sp),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        SizedBox(height: 2.h),
                        Text(t.title, style: T.bodyStrong.copyWith(fontSize: 15.sp), maxLines: 2, overflow: TextOverflow.ellipsis),
                        SizedBox(height: 2.h),
                        Text(testWhenLine(t), style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
                ],
              ),
              if (score != null && score.total > 0) ...[
                SizedBox(height: 12.h),
                Row(
                  children: [
                    Expanded(child: AppProgress(score.score / score.total, tone: score.percent >= 40 ? Tone.success : Tone.danger, height: 6)),
                    SizedBox(width: 10.w),
                    Text('${score.percent}%', style: T.smallStrong),
                  ],
                ),
              ],
              SizedBox(height: 10.h),
              Wrap(
                spacing: 6.w,
                runSpacing: 6.h,
                children: [
                  Pill(label, tone: tone, dot: true),
                  Pill('${t.questions.length} questions', tone: Tone.neutral),
                  if (t.totalMarks > 0) Pill('${t.totalMarks} marks', tone: Tone.neutral),
                  if (live) Pill('${t.remainingAt(now).inMinutes} min left', tone: Tone.danger, icon: Icons.timer_outlined),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
