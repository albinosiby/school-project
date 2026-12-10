import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../bloc/assignment_slots_bloc.dart';
import '../bloc/engage_notice.dart';
import '../models/assignment_slot_models.dart';
import 'widgets/engage_widgets.dart';

/// More > Assignment Marks: the graded assignments each class owes in the teacher's subjects, numbered as the school
/// planned them, term by term. Homework is separate and does not count here. A slot opens its marks sheet.
class AssignmentMarksScreen extends StatelessWidget {
  const AssignmentMarksScreen({super.key});
  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<AssignmentSlotsBloc>()..add(const AssignmentSlotsLoadRequested()),
    child: const _ListView(),
  );
}

class _ListView extends StatelessWidget {
  const _ListView();
  @override
  Widget build(BuildContext context) {
    final st = context.watch<AssignmentSlotsBloc>().state;
    if (st.status != EngageStatus.loaded) {
      return DetailScaffold(
        title: 'Assignment Marks',
        fallbackRoute: '/more',
        body: EngageStatusBody(status: st.status, error: st.error, onRetry: () => context.read<AssignmentSlotsBloc>().add(const AssignmentSlotsLoadRequested())),
      );
    }
    final groups = st.groups;
    final done = st.slots.where((s) => s.marked).length;
    return DetailScaffold(
      title: 'Assignment Marks',
      subtitle: st.slots.isEmpty ? null : '$done of ${st.slots.length} marked',
      fallbackRoute: '/more',
      body: st.slots.isEmpty
          ? const Center(child: AppEmptyState('No graded assignments', hint: 'The school has not planned assignments for your classes and subjects. Homework is separate.', icon: Icons.assignment_outlined))
          : ListView(
              key: const Key('assignment-slots-list'),
              padding: EdgeInsets.all(S.page),
              children: [
                Text('Graded assignments planned by the school. Homework is separate and does not count here.', style: T.small),
                SizedBox(height: 12.h),
                for (final e in groups.entries) _GroupCard(e.key, e.value),
              ],
            ),
    );
  }
}

class _GroupCard extends StatelessWidget {
  const _GroupCard(this.title, this.slots);
  final String title;
  final List<AssignmentSlot> slots;

  @override
  Widget build(BuildContext context) {
    final periods = <String, List<AssignmentSlot>>{};
    for (final s in slots) {
      (periods[s.periodName] ??= []).add(s);
    }
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: AppCard(
        radius: R.lg,
        padding: EdgeInsets.all(12.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(child: Text(title, style: T.bodyStrong)),
                Pill('Out of ${slots.first.maxMarks}', tone: Tone.neutral),
              ],
            ),
            for (final p in periods.entries) ...[
              SizedBox(height: 10.h),
              Text('${p.key.toUpperCase()}  ${p.value.where((s) => s.marked).length}/${p.value.length}', style: T.small.copyWith(fontSize: 11.sp, color: C.slate, letterSpacing: .5)),
              SizedBox(height: 6.h),
              Wrap(
                spacing: 8.w,
                runSpacing: 8.h,
                children: [
                  for (final s in p.value)
                    InkWell(
                      key: ValueKey('slot-${s.id}'),
                      borderRadius: BorderRadius.circular(R.md),
                      onTap: () => context.push(RoutePaths.assignmentMarksSheet(s.id)),
                      child: Container(
                        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 8.h),
                        decoration: BoxDecoration(
                          color: s.marked ? C.successSoft.withValues(alpha: .5) : null,
                          border: Border.all(color: s.marked ? C.success.withValues(alpha: .4) : C.border),
                          borderRadius: BorderRadius.circular(R.md),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('Assignment ${s.number}', style: T.smallStrong),
                            Text(s.marked ? '${s.marks.length} marked · avg ${s.average}%' : 'Not marked', style: T.small.copyWith(fontSize: 11.sp)),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// The marks sheet of one assignment: topic, date given and a mark per student out of the planned maximum.
class AssignmentMarksSheetScreen extends StatelessWidget {
  const AssignmentMarksSheetScreen({super.key, required this.id});
  final String id;
  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<AssignmentSlotsBloc>()..add(const AssignmentSlotsLoadRequested()),
    child: _Sheet(id),
  );
}

class _Sheet extends StatefulWidget {
  const _Sheet(this.id);
  final String id;
  @override
  State<_Sheet> createState() => _SheetState();
}

class _SheetState extends State<_Sheet> {
  final title = TextEditingController();
  final marks = <String, TextEditingController>{};
  List<({String id, String name, String roll})>? roster;
  String date = '';
  bool filled = false;

  @override
  void dispose() {
    title.dispose();
    for (final c in marks.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _fill(AssignmentSlot slot) async {
    filled = true;
    title.text = slot.title;
    date = slot.date;
    final list = await context.read<AssignmentSlotsBloc>().roster(slot.classId);
    if (!mounted) return;
    setState(() {
      roster = list;
      for (final s in list) {
        marks[s.id] = TextEditingController(text: slot.marks[s.id]?.toString() ?? '');
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final st = context.watch<AssignmentSlotsBloc>().state;
    final slot = st.byId(widget.id);
    if (st.status != EngageStatus.loaded || slot == null) {
      return DetailScaffold(title: 'Assignment', fallbackRoute: RoutePaths.assignmentMarks, body: EngageStatusBody(status: st.status, error: st.error, notFound: 'Assignment not found'));
    }
    if (!filled) _fill(slot);
    final list = roster ?? const [];
    final problem = assignmentMarksError(marks.values.map((c) => c.text), slot.maxMarks);
    final marked = marks.values.where((c) => c.text.trim().isNotEmpty).length;
    return DetailScaffold(
      title: 'Assignment ${slot.number} of ${slot.of}',
      subtitle: '${slot.subject} · ${slot.cls} · ${slot.periodName}',
      fallbackRoute: RoutePaths.assignmentMarks,
      bottom: Padding(
        padding: EdgeInsets.fromLTRB(S.page, 8.h, S.page, 12.h),
        child: AppButton(
          'Save marks ($marked of ${list.length})',
          onPressed: problem.isNotEmpty || roster == null
              ? null
              : () {
                  context.read<AssignmentSlotsBloc>().add(AssignmentMarksSaved(slot.id, title: title.text, date: date, marks: {
                    for (final s in list) s.id: ?int.tryParse(marks[s.id]!.text.trim()),
                  }));
                  AppDialogs.showSnackBar(context, message: 'Assignment marks saved');
                  context.canPop() ? context.pop() : context.go(RoutePaths.assignmentMarks);
                },
        ),
      ),
      body: ListView(
        key: const Key('assignment-sheet-list'),
        padding: EdgeInsets.all(S.page),
        children: [
          AppTextField(label: 'Topic or title', hint: 'e.g. Chapter 3 worksheet', controller: title),
          SizedBox(height: 10.h),
          AppCard(
            radius: R.lg,
            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
            onTap: () async {
              final picked = await showDatePicker(context: context, initialDate: parseIso(date) ?? DateTime.now(), firstDate: DateTime.now().subtract(const Duration(days: 400)), lastDate: DateTime.now().add(const Duration(days: 30)));
              if (picked != null) setState(() => date = isoOf(picked));
            },
            child: Row(
              children: [
                Icon(Icons.event_outlined, size: 20.r, color: C.slate),
                SizedBox(width: 10.w),
                Expanded(child: Text(date.isEmpty ? 'Given on: not set' : 'Given on ${fmtDate(date, year: true)}', style: T.body)),
              ],
            ),
          ),
          SizedBox(height: 14.h),
          Row(
            children: [
              Expanded(child: Text('Marks out of ${slot.maxMarks}', style: T.bodyStrong)),
              Text('$marked of ${list.length} marked', style: T.small),
            ],
          ),
          if (problem.isNotEmpty)
            Padding(
              padding: EdgeInsets.only(top: 6.h),
              child: Text(problem, style: T.small.copyWith(color: C.danger)),
            ),
          SizedBox(height: 8.h),
          if (roster != null && list.isEmpty) const AppEmptyState('No students in this class', icon: Icons.group_off_outlined),
          for (final s in list)
            Padding(
              padding: EdgeInsets.only(bottom: 8.h),
              child: Row(
                children: [
                  SizedBox(width: 30.w, child: Text(s.roll, style: T.small)),
                  Expanded(child: Text(s.name, style: T.body, maxLines: 1, overflow: TextOverflow.ellipsis)),
                  SizedBox(
                    width: 64.w,
                    child: TextField(
                      key: ValueKey('mark-${s.id}'),
                      controller: marks[s.id],
                      keyboardType: TextInputType.number,
                      textAlign: TextAlign.center,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(4)],
                      onChanged: (_) => setState(() {}),
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: '–',
                        contentPadding: EdgeInsets.symmetric(vertical: 10.h),
                        border: OutlineInputBorder(borderRadius: BorderRadius.circular(R.md)),
                        errorText: (int.tryParse(marks[s.id]!.text.trim()) ?? 0) > slot.maxMarks ? '' : null,
                        errorStyle: const TextStyle(height: 0),
                      ),
                    ),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}
