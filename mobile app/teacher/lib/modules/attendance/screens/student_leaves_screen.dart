import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../engage/models/attachment_models.dart';
import '../../engage/screens/widgets/engage_widgets.dart' show openFileRef;
import '../../school/models/school_models.dart';
import '../bloc/load_status.dart';
import '../bloc/slips_bloc.dart';
import '../bloc/slips_events.dart';
import '../bloc/slips_states.dart';
import '../models/attendance_models.dart';
import 'widgets/att_widgets.dart';

/// Student leave requests parents send from the parent app (`student_leaves` of the teacher's classes, shown through
/// the `att_slips` collection). Pending / Approved / Rejected, filtered by class. The class teacher approves or rejects
/// right on the card (a reason is required to reject); the card opens the full leave slip. Push notifications for a new
/// request open this page (route RoutePaths.studentLeaves).
class StudentLeavesScreen extends StatelessWidget {
  const StudentLeavesScreen({super.key});
  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<SlipsBloc>()..add(const SlipsLoadRequested()),
    child: const _StudentLeavesView(),
  );
}

/// A slip still waiting for a decision (Clarify = the teacher asked the parent; the shared doc stays Pending).
bool isPendingSlip(LeaveSlip s) => !s.decided;

/// The class of [s]: from the shared doc, else from the student.
SchoolClass? slipClass(SlipsState st, LeaveSlip s) {
  final id = s.classId.isNotEmpty ? s.classId : st.student(s.studentId)?.classId ?? '';
  return st.classes.where((c) => c.id == id).firstOrNull;
}

class _StudentLeavesView extends StatefulWidget {
  const _StudentLeavesView();
  @override
  State<_StudentLeavesView> createState() => _StudentLeavesViewState();
}

class _StudentLeavesViewState extends State<_StudentLeavesView> {
  static const _all = 'All classes';
  int _tab = 0;
  String _class = _all;

  @override
  Widget build(BuildContext context) {
    final s = context.watch<SlipsBloc>().state;
    if (s.status != LoadStatus.loaded) {
      return DetailScaffold(title: 'Student leave requests', fallbackRoute: RoutePaths.more, body: attLoading());
    }
    final labels = {for (final c in s.classes) 'Class ${c.label}': c.id};
    final classId = labels[_class];
    final mine = [
      for (final sl in s.leaveSlips)
        if (classId == null || slipClass(s, sl)?.id == classId) sl,
    ];
    final pending = mine.where(isPendingSlip).toList()..sort((a, b) => a.from.compareTo(b.from));
    String decidedKey(LeaveSlip l) => l.decidedAt ?? l.from;
    final approved = mine.where((l) => l.status == 'Approved').toList()
      ..sort((a, b) => decidedKey(b).compareTo(decidedKey(a)));
    final rejected = mine.where((l) => l.status == 'Rejected').toList()
      ..sort((a, b) => decidedKey(b).compareTo(decidedKey(a)));
    final shown = switch (_tab) {
      1 => approved,
      2 => rejected,
      _ => pending,
    };
    return DetailScaffold(
      title: 'Student leave requests',
      subtitle: 'From parents of your classes',
      fallbackRoute: RoutePaths.more,
      body: Column(
        children: [
          Padding(
            padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 0),
            child: AppIconSegmented(
              labels: const ['Pending', 'Approved', 'Rejected'],
              icons: const [Icons.hourglass_top_rounded, Icons.check_circle_outline_rounded, Icons.cancel_outlined],
              index: _tab,
              badges: {0: pending.length},
              onChanged: (i) => setState(() => _tab = i),
            ),
          ),
          if (labels.length > 1)
            Padding(
              padding: EdgeInsets.fromLTRB(S.page, 10.h, 0, 0),
              child: FilterChips(
                items: [_all, ...labels.keys],
                value: _class,
                onChanged: (v) => setState(() => _class = v),
              ),
            ),
          Expanded(
            child: ListView(
              padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 24.h),
              children: [
                if (shown.isEmpty)
                  AppEmptyState(
                    switch (_tab) {
                      1 => 'No approved requests',
                      2 => 'No rejected requests',
                      _ => 'No pending requests',
                    },
                    hint: switch (_tab) {
                      0 => 'When a parent applies for leave, the request shows here.',
                      _ => null,
                    },
                    icon: Icons.event_available_outlined,
                  ),
                for (final sl in shown) StudentLeaveCard(slip: sl, s: s),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

String _range(LeaveSlip l) {
  final f = DateTime.tryParse(l.from), t = DateTime.tryParse(l.to);
  if (f == null) return l.from;
  final days = '${l.days} ${l.days == 1 ? 'day' : 'days'}';
  if (t == null || l.from == l.to) return '${DateFormat('EEE, d MMM').format(f)} • $days';
  return '${DateFormat('d MMM').format(f)} – ${DateFormat('d MMM').format(t)} • $days';
}

String _when(String iso) {
  final d = DateTime.tryParse(iso);
  return d == null ? iso : DateFormat('d MMM, h:mm a').format(d.toLocal());
}

/// One request: student, class, type, dates, reason, who applied, attachment, status, and the decision buttons.
class StudentLeaveCard extends StatelessWidget {
  const StudentLeaveCard({super.key, required this.slip, required this.s});
  final LeaveSlip slip;
  final SlipsState s;

  Future<void> _reject(BuildContext context, String name) async {
    final bloc = context.read<SlipsBloc>();
    final r = await askReason(
      context,
      title: 'Reject leave request',
      hint: 'Reason for the parent',
      action: 'Reject',
      maxLength: 2000,
    );
    if (r == null || !context.mounted) return;
    bloc.add(LeaveSlipStatusChanged(slip.id, 'Rejected', note: r));
    toast(context, 'Leave rejected for $name');
  }

  @override
  Widget build(BuildContext context) {
    final st = s.student(slip.studentId);
    final cls = slipClass(s, slip);
    final name = slip.name.isNotEmpty ? slip.name : st?.name ?? 'Student';
    final roll = slip.roll != 0 ? slip.roll : st?.roll ?? 0;
    final canDecide = cls?.classTeacher ?? false;
    final medical = slip.cat == 'medical' || slip.type.toLowerCase().contains('medical');
    final status = slip.status == 'Clarify' ? 'Asked parent' : slip.status;
    final attachment = slip.attachment;
    final file = attachment.isEmpty
        ? null
        : FileRef.fromJson({...attachment, 'contentType': attachment['type'] ?? attachment['contentType'] ?? ''});
    return Semantics(
      container: true,
      label: 'Leave request from $name',
      child: AppCard(
        margin: EdgeInsets.only(bottom: 12.h),
        padding: EdgeInsets.all(14.r),
        onTap: () => context.push(RoutePaths.leaveSlip(slip.id)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Avatar(name, size: 40),
                SizedBox(width: 10.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(name, style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                      Text(
                        [if (roll != 0) 'Roll $roll', if (cls != null) 'Class ${cls.label}'].join(' • '),
                        style: T.small,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                Pill(status, tone: toneForStatus(slip.status)),
              ],
            ),
            SizedBox(height: 10.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                Pill(
                  slip.type.isEmpty ? 'Leave' : slip.type,
                  tone: medical ? Tone.danger : Tone.brand,
                  icon: medical ? Icons.monitor_heart_outlined : Icons.event_busy_outlined,
                ),
              ],
            ),
            _Line(Icons.date_range_rounded, _range(slip), strong: true),
            if (slip.reason.isNotEmpty) _Line(Icons.subject_rounded, slip.reason),
            if (slip.note.isNotEmpty && slip.note != slip.reason) _Line(Icons.format_quote_rounded, slip.note),
            if (slip.parent.isNotEmpty || slip.appliedOn.isNotEmpty)
              _Line(
                Icons.person_outline_rounded,
                [
                  if (slip.parent.isNotEmpty) 'Applied by ${slip.parent}' else 'Applied',
                  if (slip.appliedOn.isNotEmpty) _when(slip.appliedOn),
                ].join(' • '),
              ),
            if (file != null) ...[
              SizedBox(height: 10.h),
              AppFileChip(
                name: file.name.isEmpty ? 'Attachment' : file.name,
                size: file.size,
                sub: file.uploaded ? 'Tap to open' : 'Not uploaded',
                onTap: file.uploaded ? () => openFileRef(context, file) : null,
              ),
            ],
            if (slip.decided) ...[
              if ((slip.decisionNote ?? '').isNotEmpty)
                Container(
                  width: double.infinity,
                  margin: EdgeInsets.only(top: 10.h),
                  padding: EdgeInsets.all(10.r),
                  decoration: BoxDecoration(
                    color: C.surface,
                    borderRadius: BorderRadius.circular(R.md),
                    border: Border.all(color: C.border),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('DECISION NOTE', style: T.capsMuted),
                      SizedBox(height: 4.h),
                      Text(slip.decisionNote!, style: T.body.copyWith(color: C.ink)),
                    ],
                  ),
                ),
              if ((slip.decidedAt ?? '').isNotEmpty)
                _Line(Icons.event_available_outlined, '${slip.status} ${_when(slip.decidedAt!)}'),
            ] else if (canDecide) ...[
              SizedBox(height: 12.h),
              Row(
                children: [
                  Expanded(
                    child: AppButton(
                      'Reject',
                      kind: BtnKind.outline,
                      small: true,
                      icon: Icons.close_rounded,
                      onPressed: () => _reject(context, name),
                    ),
                  ),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: AppButton(
                      'Approve',
                      small: true,
                      icon: Icons.check_rounded,
                      onPressed: () {
                        context.read<SlipsBloc>().add(LeaveSlipStatusChanged(slip.id, 'Approved'));
                        toast(context, 'Leave approved for $name');
                      },
                    ),
                  ),
                ],
              ),
            ] else
              _Line(Icons.info_outline_rounded, 'The class teacher decides this request.'),
          ],
        ),
      ),
    );
  }
}

class _Line extends StatelessWidget {
  const _Line(this.icon, this.text, {this.strong = false});
  final IconData icon;
  final String text;
  final bool strong;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(top: 8.h),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 16.r, color: C.slate),
        SizedBox(width: 8.w),
        Expanded(child: Text(text, style: strong ? T.smallStrong : T.small)),
      ],
    ),
  );
}
