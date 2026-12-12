import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../gate_pass/repositories/gate_pass_repository_interface.dart';
import '../../shared/widgets/check_in_card.dart' show showResult;
import '../../shell/screens/widgets/staff_tab_header.dart';
import '../bloc/staff_leave_bloc.dart';

Tone leaveStatusTone(String s) => switch (s) {
  'Approved' || 'Completed' => Tone.success,
  'Rejected' => Tone.danger,
  'Cancelled' => Tone.neutral,
  _ => Tone.warning,
};

String fmtDays(double d) => d == d.roundToDouble() ? '${d.toInt()}' : d.toStringAsFixed(1);

/// Leave tab (office staff): balance per policy type, Apply, and the history with the office's decision note.
class StaffLeaveScreen extends StatelessWidget {
  const StaffLeaveScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<StaffLeaveFormBloc>(
    create: (_) => getIt<StaffLeaveFormBloc>(),
    child: BlocListener<StaffLeaveFormBloc, StaffLeaveFormState>(
      listener: (context, s) => showResult(context, error: s.error, done: s.withdrawn ? 'Leave request withdrawn' : null),
      child: ColoredBox(
        color: C.surface,
        child: Column(children: [
          const StaffTabHeader(title: 'Leave', icon: Icons.event_note_rounded, subtitle: 'Balance, requests and decisions'),
          Expanded(
            child: DataView<StaffLeaveBloc, LeaveOverview>(
              create: () => getIt<StaffLeaveBloc>(),
              refreshable: false,
              builder: (context, o) => _Body(o: o),
            ),
          ),
        ]),
      ),
    ),
  );
}

class _Body extends StatelessWidget {
  const _Body({required this.o});
  final LeaveOverview o;

  @override
  Widget build(BuildContext context) {
    final busy = context.watch<StaffLeaveFormBloc>().state.busy;
    final balance = <Widget>[
      SectionHeader('Balance this year', icon: Icons.donut_large_rounded),
      SizedBox(height: 8.h),
      Wrap(spacing: 8.w, runSpacing: 8.h, children: [
        for (final b in o.balance)
          SizedBox(
            width: 170.w,
            child: AppSurfaceCard(
              padding: EdgeInsets.all(12.w),
              semanticLabel: '${b.type.type}: ${fmtDays(b.left)} of ${b.type.total} days left',
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(b.type.name, style: T.smallStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                SizedBox(height: 4.h),
                Text('${fmtDays(b.left)} left', style: T.h2),
                Text('${fmtDays(b.used)} of ${b.type.total} used', style: T.small),
                SizedBox(height: 6.h),
                ClipRRect(
                  borderRadius: BorderRadius.circular(R.pill),
                  child: LinearProgressIndicator(value: b.type.total == 0 ? 0 : (b.used / b.type.total).clamp(0, 1).toDouble(), minHeight: 6.h, backgroundColor: C.border, color: C.primary),
                ),
              ]),
            ),
          ),
      ]),
      SizedBox(height: 14.h),
      AppButton('Apply for leave', key: const Key('apply_leave'), icon: Icons.add_rounded, onPressed: () => context.push(RoutePaths.applyLeave)),
      StreamBuilder<bool>(
        stream: getIt<IGatePassRepository>().watchEnabled(),
        builder: (_, gpSnap) => gpSnap.data == true
            ? Padding(
                padding: EdgeInsets.only(top: 10.h),
                child: AppButton('Gate pass', kind: BtnKind.outline, icon: Icons.exit_to_app_rounded, onPressed: () => context.push(RoutePaths.gatePass)),
              )
            : const SizedBox.shrink(),
      ),
      SizedBox(height: 16.h),
    ];
    final history = <Widget>[
      SectionHeader('My requests', icon: Icons.history_rounded),
      SizedBox(height: 8.h),
      if (o.leaves.isEmpty)
        const AppEmptyState('No leave requests yet', hint: 'Apply for leave and the office sees it in its approvals queue.', icon: Icons.event_available_rounded),
      for (final l in o.leaves)
        Padding(
          padding: EdgeInsets.only(bottom: 10.h),
          child: AppEntryCard(
            icon: l.type.toLowerCase().contains('medical') || l.type.toLowerCase().contains('sick') ? Icons.medical_services_rounded : Icons.beach_access_rounded,
            tone: leaveStatusTone(l.status),
            title: '${l.type.isEmpty ? 'Leave' : l.type} · ${fmtDays(l.days)} ${l.days == 1 ? 'day' : 'days'}',
            meta: l.to.isEmpty || l.to == l.from ? fmtIsoDay(l.from) : '${fmtIsoDay(l.from)} – ${fmtIsoDay(l.to)}',
            body: [
              l.reason,
              if (l.decisionNote.isNotEmpty) 'Office: ${l.decisionNote}',
              if (l.status == 'Cancelled') 'Withdrawn by you',
            ].where((e) => e.isNotEmpty).join('\n'),
            badge: Pill(l.status == 'Cancelled' ? 'Withdrawn' : l.status, tone: leaveStatusTone(l.status)),
            footer: [
              if (l.isPending)
                TextButton(
                  key: Key('withdraw_${l.id}'),
                  onPressed: busy
                      ? null
                      : () async {
                          final ok = await AppDialogs.showConfirmDialog(
                            context,
                            title: 'Withdraw request?',
                            message: 'The request is removed from the office\'s approvals queue. A withdrawn copy stays in your history.',
                            confirm: 'Withdraw',
                            danger: true,
                          );
                          if (ok && context.mounted) context.read<StaffLeaveFormBloc>().add(WithdrawStaffLeave(l.id));
                        },
                  child: Text('Withdraw', style: T.smallStrong.copyWith(color: C.danger)),
                ),
            ],
          ),
        ),
    ];
    return AppTabBody(
      onRefresh: () async {
        context.read<StaffLeaveBloc>().add(const RefreshData());
        await Future<void>.delayed(const Duration(milliseconds: 400));
      },
      side: history,
      children: balance,
    );
  }
}
