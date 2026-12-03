import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../shared/widgets/check_in_card.dart';
import '../../shell/screens/widgets/staff_tab_header.dart';
import '../bloc/staff_attendance_bloc.dart';
import 'widgets/regularization_sheet.dart';

/// Attendance tab (office staff): today's check-in, the month's days and correction (regularization) requests.
class StaffAttendanceScreen extends StatefulWidget {
  const StaffAttendanceScreen({super.key});
  @override
  State<StaffAttendanceScreen> createState() => _StaffAttendanceScreenState();
}

class _StaffAttendanceScreenState extends State<StaffAttendanceScreen> {
  late DateTime _month = DateTime(Clock.now().year, Clock.now().month);

  @override
  Widget build(BuildContext context) => BlocProvider<StaffAttendanceActionBloc>(
    create: (_) => getIt<StaffAttendanceActionBloc>(),
    child: BlocListener<StaffAttendanceActionBloc, StaffActionState>(
      listener: (context, s) => showResult(context, error: s.error, done: s.done),
      child: ColoredBox(
        color: C.surface,
        child: Column(children: [
          const StaffTabHeader(title: 'Attendance', icon: Icons.fact_check_rounded, subtitle: 'Check-in, history and corrections'),
          Expanded(
            child: DataView<StaffAttendanceBloc, StaffAttendanceMonth>(
              create: () => getIt<StaffAttendanceBloc>(),
              dataKey: isoMonth(_month),
              refreshable: false,
              builder: (context, data) => _Body(
                data: data,
                month: _month,
                onMonth: (m) => setState(() => _month = m),
              ),
            ),
          ),
        ]),
      ),
    ),
  );
}

class _Body extends StatelessWidget {
  const _Body({required this.data, required this.month, required this.onMonth});
  final StaffAttendanceMonth data;
  final DateTime month;
  final ValueChanged<DateTime> onMonth;

  @override
  Widget build(BuildContext context) {
    final action = context.watch<StaffAttendanceActionBloc>();
    final t = data.today;
    final thisMonth = isoMonth(month) == isoMonth(Clock.now());
    final today = <Widget>[
      CheckInCard(
        inTime: t?.inTime,
        outTime: t?.outTime,
        status: t?.status,
        checkInBy: data.checkInBy,
        earlyOut: t?.earlyOut ?? false,
        busy: action.state.busy,
        onCheckIn: () => action.add(const StaffCheckIn()),
        onCheckOut: () => action.add(const StaffCheckOut()),
      ),
      SizedBox(height: 16.h),
      SectionHeader('Corrections', icon: Icons.edit_calendar_outlined, action: 'New request', onAction: () => showRegularizationSheet(context, action)),
      SizedBox(height: 8.h),
      if (data.regularizations.isEmpty)
        AppSurfaceCard(child: Text('Forgot to punch in or out? Ask the office to correct the day.', style: T.body))
      else
        for (final r in data.regularizations) _RegularizationCard(r: r, action: action),
      SizedBox(height: 8.h),
    ];
    final history = <Widget>[
      Row(children: [
        IconButton(tooltip: 'Previous month', onPressed: () => onMonth(DateTime(month.year, month.month - 1)), icon: const Icon(Icons.chevron_left_rounded)),
        Expanded(child: Text(fmtMonth(month), style: T.h3, textAlign: TextAlign.center)),
        IconButton(tooltip: 'Next month', onPressed: thisMonth ? null : () => onMonth(DateTime(month.year, month.month + 1)), icon: const Icon(Icons.chevron_right_rounded)),
      ]),
      SizedBox(height: 8.h),
      Row(children: [
        Expanded(child: StatTile(label: 'Present', value: '${data.count('Present')}', tone: Tone.success)),
        SizedBox(width: 8.w),
        Expanded(child: StatTile(label: 'Late', value: '${data.count('Late')}', tone: Tone.warning)),
        SizedBox(width: 8.w),
        Expanded(child: StatTile(label: 'Leave', value: '${data.count('Leave')}', tone: Tone.purple)),
      ]),
      SizedBox(height: 12.h),
      if (data.days.isEmpty)
        const AppEmptyState('No days recorded', hint: 'Check-ins of this month appear here.', icon: Icons.event_busy_rounded)
      else
        AppSurfaceCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (final (i, d) in data.days.indexed) ...[
              if (i > 0) const Divider(height: 1, color: C.border),
              ListTile(
                title: Text(fmtIsoDay(d.date), style: T.bodyStrong),
                subtitle: Text(
                  '${clock24(d.inTime)} – ${clock24(d.outTime)}${d.earlyOut ? ' · $kLeftEarly' : ''}${d.source == 'admin' ? ' · corrected by office' : ''}${d.note.isEmpty ? '' : ' · ${d.note}'}',
                  style: T.small,
                ),
                trailing: Pill(d.status, tone: dayTone(d.status)),
              ),
            ],
          ]),
        ),
    ];
    return AppTabBody(
      onRefresh: () async {
        context.read<StaffAttendanceBloc>().add(const RefreshData());
        await Future<void>.delayed(const Duration(milliseconds: 400));
      },
      side: history,
      children: today,
    );
  }
}

class _RegularizationCard extends StatelessWidget {
  const _RegularizationCard({required this.r, required this.action});
  final Regularization r;
  final StaffAttendanceActionBloc action;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 10.h),
    child: AppEntryCard(
      icon: Icons.edit_calendar_rounded,
      tone: r.status == 'Approved' ? Tone.success : r.status == 'Rejected' ? Tone.danger : Tone.warning,
      title: '${r.type} at ${clock24(r.time)}',
      meta: fmtIsoDay(r.date),
      body: r.reason + (r.decisionNote.isEmpty ? '' : '\nOffice: ${r.decisionNote}'),
      badge: Pill(r.status, tone: r.status == 'Approved' ? Tone.success : r.status == 'Rejected' ? Tone.danger : Tone.warning),
      footer: [
        if (r.isPending) ...[
          TextButton(onPressed: () => showRegularizationSheet(context, action, editing: r), child: Text('Edit', style: T.smallStrong.copyWith(color: C.primary))),
          TextButton(
            onPressed: () async {
              final ok = await AppDialogs.showConfirmDialog(context, title: 'Withdraw request?', message: 'The office will no longer see this correction request.', confirm: 'Withdraw', danger: true);
              if (ok) action.add(WithdrawRegularization(r.id));
            },
            child: Text('Withdraw', style: T.smallStrong.copyWith(color: C.danger)),
          ),
        ],
      ],
    ),
  );
}
