import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../shared/widgets/check_in_card.dart' show showResult;
import '../bloc/tasks_bloc.dart';
import 'widgets/task_card.dart';

/// One task (also opened from a push with route `/tasks/{id}`): details, timeline, **Start** and **Mark done**.
class TaskDetailScreen extends StatelessWidget {
  const TaskDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => BlocProvider<TaskActionBloc>(
    create: (_) => getIt<TaskActionBloc>(),
    child: BlocListener<TaskActionBloc, TaskActionState>(
      listener: (context, s) => showResult(context, error: s.error, done: s.done),
      child: DetailScaffold(
        title: 'Task',
        fallbackRoute: RoutePaths.tasks,
        body: DataView<TasksBloc, List<StaffTask>>(
          create: () => getIt<TasksBloc>(),
          builder: (context, tasks) {
            final t = tasks.where((x) => x.id == id).firstOrNull;
            if (t == null) {
              return const Center(child: AppEmptyState('Task not found', hint: 'It may have been reassigned or removed by the office.', icon: Icons.handyman_outlined));
            }
            return _TaskBody(task: t);
          },
        ),
      ),
    ),
  );
}

class _TaskBody extends StatelessWidget {
  const _TaskBody({required this.task});
  final StaffTask task;

  String _when(String? iso) {
    final d = DateTime.tryParse(iso ?? '')?.toLocal();
    return d == null ? '' : '${fmtDate(d, year: true)} · ${fmtClock(d)}';
  }

  @override
  Widget build(BuildContext context) {
    final t = task;
    final overdue = t.isOverdue(Clock.now());
    final busy = context.watch<TaskActionBloc>().state.busy;
    final steps = <(IconData, String, String, String?)>[
      (Icons.assignment_ind_rounded, 'Assigned${t.createdByName.isEmpty ? '' : ' by ${t.createdByName}'}', _when(t.createdAt), null),
      if (t.startedAt != null) (Icons.play_circle_rounded, 'Started', _when(t.startedAt), null),
      if (t.doneAt != null) (Icons.task_alt_rounded, 'Done', _when(t.doneAt), t.doneNote),
      if (t.cancelledAt != null || t.isCancelled) (Icons.block_rounded, 'Cancelled by the office', _when(t.cancelledAt), t.cancelReason),
    ];
    return ListView(
      padding: EdgeInsets.all(16.w),
      children: [
        Wrap(spacing: 8.w, runSpacing: 6.h, children: [
          Pill(t.status, tone: taskStatusTone(t.status)),
          Pill('${t.priority} priority', tone: taskPriorityTone(t.priority), dot: true),
          if (overdue) const Pill('Overdue', tone: Tone.danger, icon: Icons.schedule_rounded),
        ]),
        SizedBox(height: 12.h),
        Text(t.title, style: T.title),
        SizedBox(height: 12.h),
        AppSurfaceCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            _Line(icon: Icons.event_rounded, label: 'Due', value: t.dueLabel, danger: overdue),
            if (t.location.isNotEmpty) _Line(icon: Icons.place_rounded, label: 'Where', value: t.location),
            if (t.details.isNotEmpty) ...[
              SizedBox(height: 6.h),
              SelectableText(t.details, style: T.body.copyWith(color: C.ink, height: 1.5)),
            ],
          ]),
        ),
        SizedBox(height: 16.h),
        if (t.canStart) ...[
          AppButton('Start', key: const Key('task_start'), icon: Icons.play_arrow_rounded, busy: busy, onPressed: busy ? null : () => context.read<TaskActionBloc>().add(StartTask(t.id))),
          SizedBox(height: 10.h),
        ],
        if (t.canComplete) ...[
          AppButton(
            'Mark done',
            key: const Key('task_done'),
            icon: Icons.check_rounded,
            kind: t.canStart ? BtnKind.outline : BtnKind.primary,
            onPressed: busy ? null : () => _showDoneSheet(context, t),
          ),
          SizedBox(height: 16.h),
        ],
        SectionHeader('Timeline', icon: Icons.timeline_rounded),
        SizedBox(height: 8.h),
        for (final (icon, title, stamp, note) in steps)
          Padding(
            padding: EdgeInsets.only(bottom: 10.h),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(icon, color: C.primary, size: 20.r),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(title, style: T.bodyStrong),
                  if (stamp.isNotEmpty) Text(stamp, style: T.small),
                  if (note != null && note.isNotEmpty) Padding(padding: EdgeInsets.only(top: 2.h), child: Text(note, style: T.body)),
                ]),
              ),
            ]),
          ),
      ],
    );
  }
}

class _Line extends StatelessWidget {
  const _Line({required this.icon, required this.label, required this.value, this.danger = false});
  final IconData icon;
  final String label, value;
  final bool danger;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 6.h),
    child: Row(children: [
      Icon(icon, size: 18.r, color: danger ? C.danger : C.slate),
      SizedBox(width: 8.w),
      Text('$label: ', style: T.smallStrong.copyWith(color: C.slate)),
      Expanded(child: Text(value, style: T.bodyStrong.copyWith(color: danger ? C.danger : C.ink))),
    ]),
  );
}

/// The optional completion note, then Done.
Future<void> _showDoneSheet(BuildContext context, StaffTask task) {
  final action = context.read<TaskActionBloc>();
  return showAppSheet<void>(
    context,
    title: 'Mark done',
    subtitle: 'Add a note for the office if anything is worth knowing (optional).',
    builder: (ctx) => _DoneForm(onSubmit: (note) => action.add(CompleteTask(task.id, note: note))),
  );
}

class _DoneForm extends StatefulWidget {
  const _DoneForm({required this.onSubmit});
  final void Function(String note) onSubmit;
  @override
  State<_DoneForm> createState() => _DoneFormState();
}

class _DoneFormState extends State<_DoneForm> {
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    AppTextField(key: const Key('task_note'), label: 'Note', hint: 'e.g. Replaced the tap washer', controller: _note, maxLines: 3, maxLength: kTaskNoteMax),
    SizedBox(height: 12.h),
    AppButton(
      'Mark done',
      key: const Key('task_done_submit'),
      icon: Icons.check_rounded,
      onPressed: () {
        widget.onSubmit(_note.text);
        Navigator.pop(context);
      },
    ),
  ]);
}
