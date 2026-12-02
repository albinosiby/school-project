import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../academics/screens/widgets/academic_section_title.dart';
import '../../academics/screens/widgets/academic_widgets.dart';
import '../bloc/homework_bloc.dart';
import '../models/homework_models.dart';

Tone homeworkTone(HomeworkStatus s) => switch (s) {
  HomeworkStatus.pending => Tone.warning,
  HomeworkStatus.submitted => Tone.brand,
  HomeworkStatus.reviewed => Tone.success,
  HomeworkStatus.overdue => Tone.danger,
};

IconData homeworkIcon(HomeworkStatus s) => switch (s) {
  HomeworkStatus.pending => Icons.assignment_outlined,
  HomeworkStatus.submitted => Icons.assignment_turned_in_outlined,
  HomeworkStatus.reviewed => Icons.task_alt_rounded,
  HomeworkStatus.overdue => Icons.assignment_late_outlined,
};

/// Homework section of the Academics tab, like the teacher's Assignments page: a hero with counts, Due / Handed in /
/// Graded tabs and assignment cards (Due grouped Overdue / Due today / This week / Later).
class HomeworkList extends StatelessWidget {
  const HomeworkList({super.key});

  @override
  Widget build(BuildContext context) =>
      ChildDataView<HomeworkBloc, List<Homework>>(
        create: () => getIt<HomeworkBloc>(),
        isEmpty: (d) => d.isEmpty,
        emptyTitle: 'No homework',
        emptyHint: 'Homework set by teachers will appear here.',
        emptyIcon: Icons.assignment_outlined,
        builder: (context, data, child) =>
            _HomeworkBody(key: ValueKey(child.id), items: data),
      );
}

class _HomeworkBody extends StatefulWidget {
  const _HomeworkBody({super.key, required this.items});
  final List<Homework> items;

  @override
  State<_HomeworkBody> createState() => _HomeworkBodyState();
}

enum _Tab { due, handedIn, graded }

const _tabNames = {_Tab.due: 'Due', _Tab.handedIn: 'Handed in', _Tab.graded: 'Graded'};

/// Whole days from [now] to the due date (negative once overdue).
int _daysLeft(Homework h, DateTime now) => dateOnly(h.due).difference(dateOnly(now)).inDays;

/// "Due today" / "Due tomorrow" / "Due in 3 days" / "Overdue by 2 days" / "Handed in 12 Nov" / "Graded".
String homeworkDueLabel(Homework h, DateTime now) {
  final s = h.statusAt(now);
  if (s == HomeworkStatus.reviewed) return h.score == null ? 'Graded' : 'Graded • ${h.score}';
  if (s == HomeworkStatus.submitted) {
    final at = h.submittedAt;
    return '${h.late ? 'Handed in late' : 'Handed in'}${at == null ? '' : ' ${fmtShort(at)}'}';
  }
  final d = _daysLeft(h, now);
  if (d < 0) return 'Overdue by ${-d} ${d == -1 ? 'day' : 'days'}';
  if (d == 0) return 'Due today';
  if (d == 1) return 'Due tomorrow';
  return 'Due in $d days • ${fmtShort(h.due)}';
}

class _HomeworkBodyState extends State<_HomeworkBody> {
  _Tab _tab = _Tab.due;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final items = widget.items;
    final due = [
      for (final h in items)
        if (h.statusAt(now) == HomeworkStatus.pending || h.statusAt(now) == HomeworkStatus.overdue) h,
    ]..sort((a, b) => a.due.compareTo(b.due));
    final handedIn = [for (final h in items) if (h.statusAt(now) == HomeworkStatus.submitted) h]
      ..sort((a, b) => (b.submittedAt ?? b.due).compareTo(a.submittedAt ?? a.due));
    final graded = [for (final h in items) if (h.statusAt(now) == HomeworkStatus.reviewed) h]..sort((a, b) => b.due.compareTo(a.due));
    final overdue = due.where((h) => _daysLeft(h, now) < 0).length;
    final week = due.where((h) {
      final d = _daysLeft(h, now);
      return d >= 0 && d < 7;
    }).length;
    final list = switch (_tab) {
      _Tab.due => due,
      _Tab.handedIn => handedIn,
      _Tab.graded => graded,
    };
    return ListView(
      key: const Key('section-list'),
      padding: academicListPadding(),
      children: [
        AcademicHero(
          eyebrow: 'Homework',
          value: '${due.length}',
          valueKey: const Key('homework-due'),
          label: due.length == 1 ? 'assignment to hand in' : 'assignments to hand in',
          action: due.isEmpty ? null : 'Next',
          onAction: due.isEmpty ? null : () => context.push(RoutePaths.homework(due.first.id)),
          stats: [
            ('$overdue', 'Overdue'),
            ('$week', 'Due this week'),
            ('${handedIn.length + graded.length}/${items.length}', 'Handed in'),
          ],
        ),
        SizedBox(height: 14.h),
        CountTabs<_Tab>(
          keyPrefix: 'hw-tab',
          items: [
            (_Tab.due, _tabNames[_Tab.due]!, due.length),
            (_Tab.handedIn, _tabNames[_Tab.handedIn]!, handedIn.length),
            (_Tab.graded, _tabNames[_Tab.graded]!, graded.length),
          ],
          value: _tab,
          onChanged: (t) => setState(() => _tab = t),
        ),
        SizedBox(height: 8.h),
        if (list.isEmpty)
          Padding(
            padding: EdgeInsets.only(top: 24.h),
            child: AppEmptyState(
              switch (_tab) {
                _Tab.due => 'Nothing due',
                _Tab.handedIn => 'Nothing waiting for marks',
                _Tab.graded => 'Nothing graded yet',
              },
              hint: switch (_tab) {
                _Tab.due => 'All homework is handed in.',
                _Tab.handedIn => 'Hand-ins the teacher has not graded show here.',
                _Tab.graded => 'Homework the teacher has marked shows here.',
              },
              icon: _tab == _Tab.due ? Icons.task_alt_rounded : Icons.assignment_outlined,
            ),
          )
        else if (_tab == _Tab.due)
          ..._grouped(due, now)
        else
          for (final h in list) HomeworkCard(h, now: now, key: Key('homework-${h.id}')),
        academicListEnd(),
      ],
    );
  }

  /// Due homework under Overdue / Due today / This week / Later.
  List<Widget> _grouped(List<Homework> items, DateTime now) {
    final groups = <String, List<Homework>>{'Overdue': [], 'Due today': [], 'This week': [], 'Later': []};
    for (final h in items) {
      final d = _daysLeft(h, now);
      groups[d < 0 ? 'Overdue' : d == 0 ? 'Due today' : d < 7 ? 'This week' : 'Later']!.add(h);
    }
    return [
      for (final g in groups.entries)
        if (g.value.isNotEmpty) ...[
          GroupLabel(g.key, count: g.value.length, color: g.key == 'Overdue' ? C.danger : null),
          for (final h in g.value) HomeworkCard(h, now: now, key: Key('homework-${h.id}')),
        ],
    ];
  }
}

/// An assignment as the parent sees it: due date block, subject, title, due chip, a three-step
/// Assigned / Handed in / Graded track and chips for score, files and attachments.
class HomeworkCard extends StatelessWidget {
  const HomeworkCard(this.h, {super.key, required this.now});
  final Homework h;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final s = h.statusAt(now);
    final left = _daysLeft(h, now);
    final open = s == HomeworkStatus.pending || s == HomeworkStatus.overdue;
    final tone = !open
        ? (s == HomeworkStatus.reviewed ? Tone.success : Tone.brand)
        : left < 0
        ? Tone.danger
        : left <= 1
        ? Tone.warning
        : Tone.brand;
    final step = switch (s) {
      HomeworkStatus.reviewed => 3,
      HomeworkStatus.submitted => 2,
      _ => 1,
    };
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        onTap: () => context.push(RoutePaths.homework(h.id)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                DateBlock(date: h.due, tone: tone),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        [h.subject, if (h.teacher.isNotEmpty) h.teacher].join(' • ').toUpperCase(),
                        style: T.capsMuted.copyWith(fontSize: 10.sp),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      SizedBox(height: 2.h),
                      Text(h.title, style: T.bodyStrong.copyWith(fontSize: 15.sp), maxLines: 2, overflow: TextOverflow.ellipsis),
                      SizedBox(height: 2.h),
                      Text(
                        homeworkDueLabel(h, now),
                        style: T.small.copyWith(color: open && left < 0 ? C.danger : (open && left <= 1 ? C.warningDark : C.slate), fontWeight: FontWeight.w600),
                      ),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
              ],
            ),
            SizedBox(height: 12.h),
            Row(
              children: [
                for (var i = 1; i <= 3; i++) ...[
                  if (i > 1) SizedBox(width: 4.w),
                  Expanded(
                    child: Container(
                      height: 6.h,
                      decoration: BoxDecoration(
                        color: i <= step ? (step == 3 ? C.success : C.primary) : C.border,
                        borderRadius: BorderRadius.circular(R.pill),
                      ),
                    ),
                  ),
                ],
                SizedBox(width: 10.w),
                Text(
                  const ['Assigned', 'Handed in', 'Graded'][step - 1],
                  style: T.small.copyWith(fontSize: 12.sp, color: C.ink),
                ),
              ],
            ),
            SizedBox(height: 10.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                Pill(
                  s == HomeworkStatus.submitted && h.late ? 'Late' : s.label,
                  tone: s == HomeworkStatus.submitted && h.late ? Tone.warning : homeworkTone(s),
                ),
                if (h.score != null) Pill('Score ${h.score}', tone: Tone.success, icon: Icons.star_outline_rounded),
                if (h.files.isNotEmpty) Pill('${h.files.length} handed in', tone: Tone.neutral, icon: Icons.upload_file_rounded),
                if (h.attachments.isNotEmpty)
                  Pill('${h.attachments.length} ${h.attachments.length == 1 ? 'file' : 'files'}', tone: Tone.neutral, icon: Icons.attach_file_rounded),
                if (open && !h.canSubmit) const Pill('Closed', tone: Tone.neutral),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
