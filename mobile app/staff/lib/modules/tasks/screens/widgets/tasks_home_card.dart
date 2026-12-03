import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../core/widgets/data_view.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../../utils/helpers/clock.dart';
import '../../../home/screens/widgets/home_widgets.dart' show StatusCard;
import '../../bloc/tasks_bloc.dart';

/// Home: how many tasks are waiting (overdue in red), the next one due, and a way into My tasks.
class TasksHomeCard extends StatelessWidget {
  const TasksHomeCard({super.key});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    SectionHeader('My tasks', icon: Icons.handyman_outlined, action: 'View all', onAction: () => context.push(RoutePaths.tasks)),
    SizedBox(height: 8.h),
    DataView<TasksBloc, List<StaffTask>>(
      create: () => getIt<TasksBloc>(),
      nested: true,
      builder: (context, tasks) {
        final now = Clock.now();
        final active = tasks.where((t) => t.isActive).toList();
        final overdue = active.where((t) => t.isOverdue(now)).length;
        final next = active.firstOrNull;
        final (title, body, tone) = next == null
            ? ('No tasks to do', 'Work the office assigns to you appears here.', Tone.success)
            : (
                '${active.length} task${active.length == 1 ? '' : 's'} to do',
                '${overdue > 0 ? '$overdue overdue · ' : ''}Next: ${next.title} · ${next.dueLabel}',
                overdue > 0 ? Tone.danger : Tone.brand,
              );
        return StatusCard(
          key: const Key('home_tasks'),
          icon: Icons.handyman_rounded,
          title: title,
          body: body,
          tone: tone,
          badge: overdue > 0 ? const Pill('Overdue', tone: Tone.danger) : null,
          onTap: () => context.push(RoutePaths.tasks),
        );
      },
    ),
    SizedBox(height: 16.h),
  ]);
}
