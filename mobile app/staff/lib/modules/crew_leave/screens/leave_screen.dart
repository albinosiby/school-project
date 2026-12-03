import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/bloc/data_bloc.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart' show Clock;
import '../../shared/widgets/crew_widgets.dart';
import '../../trips/screens/widgets/trip_card.dart';
import '../bloc/leave_bloc.dart';
import '../models/leave_models.dart';

/// Figma 1.11.1 Leave History: own requests with status; withdraw while pending.
class LeaveScreen extends StatelessWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<LeaveFormBloc>(
    create: (_) => getIt<LeaveFormBloc>(),
    child: BlocListener<LeaveFormBloc, LeaveFormState>(
      listenWhen: (a, b) => b.error != null,
      listener: (context, s) => ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(behavior: SnackBarBehavior.floating, backgroundColor: C.danger, content: Text(s.error!))),
      child: DetailScaffold(
        title: 'Leave requests',
        fallbackRoute: RoutePaths.profile,
        fab: FloatingActionButton.extended(onPressed: () => context.push(RoutePaths.applyLeave), backgroundColor: C.primary, foregroundColor: Colors.white, icon: const Icon(Icons.add_rounded), label: const Text('Apply')),
        body: DataView<LeavesBloc, List<CrewLeave>>(
          create: () => getIt<LeavesBloc>(),
          builder: (context, leaves) => ListView(
            padding: EdgeInsets.fromLTRB(16.w, 16.h, 16.w, 90.h),
            children: [
              _QuotaBalance(leaves: leaves),
              if (leaves.isEmpty)
                Padding(
                  padding: EdgeInsets.only(top: 40.h),
                  child: const AppEmptyState('No leave requests', hint: 'Tap Apply to request leave. The transport office approves it.', icon: Icons.event_busy_rounded),
                ),
              for (final l in leaves)
                AppEntryCard(
                  icon: l.type == 'Sick' ? Icons.medical_services_rounded : l.type == 'Emergency' ? Icons.warning_rounded : Icons.beach_access_rounded,
                  tone: leaveTone(l.status),
                  title: '${l.type} leave · ${l.days} ${l.days == 1 ? 'day' : 'days'}',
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
                        child: Text('Withdraw', style: T.smallStrong.copyWith(color: C.danger)),
                      ),
                  ],
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

/// This year's days taken against the role's leave quota, per crew leave type that has one; nothing without a quota.
class _QuotaBalance extends StatelessWidget {
  const _QuotaBalance({required this.leaves});
  final List<CrewLeave> leaves;

  @override
  Widget build(BuildContext context) => BlocProvider<CrewLeaveQuotaBloc>(
    create: (_) => getIt<CrewLeaveQuotaBloc>()..add(const LoadData()),
    child: BlocBuilder<CrewLeaveQuotaBloc, DataState<Map<String, int>>>(
      builder: (context, s) {
        final rows = crewLeaveBalance(s.data ?? const {}, leaves, year: Clock.now().year);
        if (rows.isEmpty) return const SizedBox.shrink();
        return Padding(
          padding: EdgeInsets.only(bottom: 16.h),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('LEAVE BALANCE ${Clock.now().year}', style: T.capsMuted),
            SizedBox(height: 8.h),
            Wrap(spacing: 8.w, runSpacing: 8.h, children: [
              for (final b in rows)
                SizedBox(
                  width: 104.w,
                  child: StatTile(
                    key: Key('quota_${b.type}'),
                    label: b.type,
                    value: '${b.used}/${b.quota}',
                    sub: 'used',
                    tone: b.left == 0 ? Tone.danger : Tone.success,
                  ),
                ),
            ]),
          ]),
        );
      },
    ),
  );
}
