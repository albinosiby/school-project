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
import '../bloc/assignments_bloc.dart';
import '../models/assignment_models.dart';

/// More > Assignment marks: the child's marks in the school's graded assignments, subject by subject. These are the
/// numbered assignments the school plans for each subject; homework is shown under Academics > Homework.
class AssignmentMarksScreen extends StatelessWidget {
  const AssignmentMarksScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Assignment marks',
    fallbackRoute: RoutePaths.more,
    body: Column(
      children: [
        const ChildSwitcher(),
        Expanded(
          child: ChildDataView<AssignmentsBloc, List<SubjectAssignments>>(
            create: () => getIt<AssignmentsBloc>(),
            isEmpty: (d) => d.isEmpty,
            emptyTitle: 'No assignment marks yet',
            emptyHint: 'Marks appear here once teachers mark a graded assignment. Homework is under Academics.',
            emptyIcon: Icons.assignment_turned_in_outlined,
            builder: (context, data, child) {
              final scored = data.fold<int>(0, (a, s) => a + s.scored), outOf = data.fold<int>(0, (a, s) => a + s.outOf);
              final count = data.fold<int>(0, (a, s) => a + s.items.length);
              return ListView(
                key: const Key('assignment-marks-list'),
                padding: academicListPadding(),
                children: [
                  AcademicHero(
                    eyebrow: 'Graded assignments',
                    value: outOf <= 0 ? '—' : '${(scored / outOf * 100).round()}%',
                    valueKey: const Key('assignment-average'),
                    label: '$scored of $outOf marks',
                    stats: [('$count', 'Marked'), ('${data.length}', data.length == 1 ? 'Subject' : 'Subjects')],
                  ),
                  SizedBox(height: 10.h),
                  for (final s in data)
                    TitledCard(
                      title: s.subject,
                      trailing: Text('${s.scored}/${s.outOf} · ${s.percent}%', style: T.smallStrong),
                      child: Column(
                        children: [
                          for (final (i, m) in s.items.indexed) ...[
                            if (i > 0) Divider(height: 16.h, color: C.border),
                            Row(
                              key: ValueKey('assignment-${m.id}'),
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(m.title.isEmpty ? 'Assignment ${m.number}' : 'Assignment ${m.number} · ${m.title}', style: T.bodyStrong.copyWith(fontSize: 14.sp), maxLines: 2, overflow: TextOverflow.ellipsis),
                                      Text([m.periodName, if (m.date != null) fmtDate(m.date!)].where((x) => x.isNotEmpty).join(' · '), style: T.small),
                                    ],
                                  ),
                                ),
                                SizedBox(width: 8.w),
                                Pill('${m.marks} / ${m.maxMarks}', tone: m.percent >= 75 ? Tone.success : (m.percent >= 40 ? Tone.brand : Tone.danger)),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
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
