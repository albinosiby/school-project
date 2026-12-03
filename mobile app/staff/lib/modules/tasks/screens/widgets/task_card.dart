import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../models/task_models.dart';

Tone taskStatusTone(String s) => switch (s) {
  TaskStatus.done => Tone.success,
  TaskStatus.inProgress => Tone.brand,
  TaskStatus.cancelled => Tone.neutral,
  _ => Tone.warning,
};

Tone taskPriorityTone(String p) => switch (p) {
  'Urgent' => Tone.danger,
  'High' => Tone.warning,
  'Low' => Tone.neutral,
  _ => Tone.brand,
};

/// One task in the list: title, where and when, priority and status, overdue marked in red.
class TaskCard extends StatelessWidget {
  const TaskCard({super.key, required this.task, required this.now, this.onTap});
  final StaffTask task;
  final DateTime now;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final overdue = task.isOverdue(now);
    return AppEntryCard(
      key: Key('task_${task.id}'),
      icon: task.isDone ? Icons.task_alt_rounded : (task.isCancelled ? Icons.block_rounded : Icons.handyman_rounded),
      tone: overdue ? Tone.danger : taskStatusTone(task.status),
      title: task.title,
      meta: [if (task.location.isNotEmpty) task.location, 'Due ${task.dueLabel}'].join(' · '),
      body: task.details.isEmpty ? null : task.details,
      badge: Pill(overdue ? 'Overdue' : task.status, tone: overdue ? Tone.danger : taskStatusTone(task.status)),
      footer: [
        Wrap(spacing: 6.w, runSpacing: 4.h, children: [
          Pill(task.priority, tone: taskPriorityTone(task.priority), dot: true),
          if (task.createdByName.isNotEmpty) Pill('From ${task.createdByName}', tone: Tone.neutral),
        ]),
      ],
      onTap: onTap,
    );
  }
}
