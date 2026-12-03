import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../bloc/tasks_bloc.dart';
import 'widgets/task_card.dart';

/// My tasks: what the principal or the office assigned to me. To do (Open / In progress, by due date, overdue marked)
/// first, then the finished ones.
class TasksScreen extends StatelessWidget {
  const TasksScreen({super.key});

  @override
  Widget build(BuildContext context) => DetailScaffold(
    title: 'My tasks',
    subtitle: 'Assigned by the school office',
    fallbackRoute: RoutePaths.home,
    body: DataView<TasksBloc, List<StaffTask>>(
      create: () => getIt<TasksBloc>(),
      isEmpty: (l) => l.isEmpty,
      emptyTitle: 'No tasks yet',
      emptyHint: 'Work the principal or the office assigns to you appears here.',
      emptyIcon: Icons.handyman_outlined,
      builder: (context, tasks) {
        final now = Clock.now();
        final active = tasks.where((t) => t.isActive).toList();
        final closed = tasks.where((t) => !t.isActive).toList();
        final overdue = active.where((t) => t.isOverdue(now)).length;
        Widget card(StaffTask t) => Padding(
          padding: EdgeInsets.only(bottom: 10.h),
          child: TaskCard(task: t, now: now, onTap: () => context.push(RoutePaths.task(t.id))),
        );
        return ListView(
          padding: EdgeInsets.all(16.w),
          children: [
            SectionHeader('To do (${active.length})', icon: Icons.pending_actions_rounded),
            SizedBox(height: 4.h),
            if (overdue > 0) Padding(padding: EdgeInsets.only(bottom: 8.h), child: Text('$overdue overdue', style: T.smallStrong.copyWith(color: C.danger))),
            SizedBox(height: 4.h),
            if (active.isEmpty) Padding(padding: EdgeInsets.only(bottom: 12.h), child: AppSurfaceCard(child: Text('Nothing to do right now.', style: T.body))),
            for (final t in active) card(t),
            if (closed.isNotEmpty) ...[
              SizedBox(height: 8.h),
              SectionHeader('Finished', icon: Icons.history_rounded),
              SizedBox(height: 8.h),
              for (final t in closed) card(t),
            ],
          ],
        );
      },
    ),
  );
}
