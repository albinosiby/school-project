import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../crew/bloc/crew_bloc.dart';
import '../../shared/widgets/crew_widgets.dart';
import '../../trips/screens/widgets/trip_card.dart';
import '../bloc/leave_bloc.dart';
import '../models/leave_models.dart';

/// Figma 1.11.1 Leave History: a summary, own requests with status (withdraw while pending) and Apply at the bottom.
class LeaveScreen extends StatelessWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context) {
    // the role's yearly leave quota from the own staff_self card (empty: no quota, no balance shown)
    final quota = context.select<CrewBloc, Map<String, int>>((b) => b.state.data?.me.terms.leaveQuota ?? const {});
    return BlocProvider<LeaveFormBloc>(
    create: (_) => getIt<LeaveFormBloc>(),
    child: BlocListener<LeaveFormBloc, LeaveFormState>(
      listenWhen: (a, b) => b.error != null,
      listener: (context, s) => ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(behavior: SnackBarBehavior.floating, backgroundColor: C.danger, content: Text(s.error!))),
      child: DetailScaffold(
        title: 'Leave requests',
        subtitle: 'Applications to the transport office',
        fallbackRoute: RoutePaths.profile,
        bottom: AppButton('Apply for leave', icon: Icons.add_rounded, onPressed: () => context.push(RoutePaths.applyLeave)),
        body: DataView<LeavesBloc, List<CrewLeave>>(
          create: () => getIt<LeavesBloc>(),
          isEmpty: (l) => l.isEmpty && quota.isEmpty,
          emptyTitle: 'No leave requests',
          emptyHint: 'Tap "Apply for leave" to request leave. The transport office approves it.',
          emptyIcon: Icons.event_busy_rounded,
          builder: (context, leaves) => ListView(
            padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 24.h),
            children: [
              _Summary(leaves: leaves),
              if (LeaveBalance.compute(quota, leaves, DateTime.now().year) case final balances when balances.isNotEmpty) ...[
                SizedBox(height: 12.h),
                LeaveBalanceCard(balances: balances, year: DateTime.now().year),
              ],
              SizedBox(height: 8.h),
              const SectionHeader('Requests', icon: Icons.event_note_outlined),
              if (leaves.isEmpty) const AppEmptyState('No leave requests', hint: 'Tap "Apply for leave" to request leave.', icon: Icons.event_busy_rounded),
              for (final l in leaves)
                Padding(
                  padding: EdgeInsets.only(bottom: 10.h),
                  child: AppEntryCard(
                    icon: l.type == 'Sick' ? Icons.medical_services_rounded : l.type == 'Emergency' ? Icons.warning_rounded : Icons.beach_access_rounded,
                    tone: leaveTone(l.status),
                    title: '${l.type} leave • ${l.days} ${l.days == 1 ? 'day' : 'days'}',
                    meta: l.from == l.to ? fmtTripDate(l.from) : '${fmtTripDate(l.from)} – ${fmtTripDate(l.to)}',
                    body: l.reason + (l.decisionNote.isEmpty ? '' : '\nOffice: ${l.decisionNote}'),
                    badge: Pill(l.status, tone: leaveTone(l.status)),
                    footer: [
                      if (l.isPending)
                        TextButton(
                          onPressed: () async {
                            final ok = await AppDialogs.showConfirmDialog(context, title: 'Withdraw request?', message: 'The office will no longer see this leave request.', confirm: 'Withdraw', danger: true);
                            if (ok && context.mounted) context.read<LeaveFormBloc>().add(WithdrawLeave(l.id));
                          },
                          child: Text('Withdraw', style: T.bodyStrong.copyWith(color: C.danger)),
                        ),
                    ],
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
  }
}

/// Days left this year per leave type with a quota: "Casual · 1 of 12 used" and "11 left".
class LeaveBalanceCard extends StatelessWidget {
  const LeaveBalanceCard({super.key, required this.balances, required this.year});
  final List<LeaveBalance> balances;
  final int year;

  @override
  Widget build(BuildContext context) => PanelCard(
    padding: EdgeInsets.all(16.r),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('LEAVE BALANCE $year', style: T.capsMuted),
        for (final b in balances) ...[
          SizedBox(height: 10.h),
          Row(
            children: [
              Expanded(child: Text('${b.type} · ${b.used} of ${b.quota} used', style: T.bodyStrong)),
              Text(
                b.remaining < 0 ? '${-b.remaining} over' : '${b.remaining} left',
                style: T.bodyStrong.copyWith(color: b.remaining <= 0 ? C.danger : C.successDark),
              ),
            ],
          ),
          SizedBox(height: 6.h),
          AppProgress(b.quota == 0 ? 0 : (b.used / b.quota).clamp(0, 1).toDouble(), tone: b.remaining <= 0 ? Tone.danger : Tone.success, height: 6),
        ],
      ],
    ),
  );
}

/// Count of requests and days, then the pending / approved / rejected split (parent app's leave summary).
class _Summary extends StatelessWidget {
  const _Summary({required this.leaves});
  final List<CrewLeave> leaves;

  @override
  Widget build(BuildContext context) {
    int count(String s) => leaves.where((l) => l.status == s).length;
    final days = leaves.where((l) => l.status != 'Rejected').fold<int>(0, (a, l) => a + l.days);
    return PanelCard(
      padding: EdgeInsets.all(16.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(Icons.event_note_rounded, size: 44),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('MY LEAVE', style: T.capsMuted),
                    Text('${leaves.length} request${leaves.length == 1 ? '' : 's'} • $days day${days == 1 ? '' : 's'}', style: T.h3),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          Row(
            children: [
              for (final (i, st) in const ['Pending', 'Approved', 'Rejected'].indexed) ...[
                if (i > 0) SizedBox(width: 8.w),
                Expanded(child: InfoCell(st.toUpperCase(), '${count(st)}')),
              ],
            ],
          ),
        ],
      ),
    );
  }
}
