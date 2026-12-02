import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../../utils/helpers/date_helper.dart' as dates;
import '../bloc/staff_leave_bloc.dart';
import 'staff_leave_screen.dart' show fmtDays;

/// Apply Leave (office staff): type from the school's leave policy, dates, reason and an optional handover note.
/// Writes `staff_leaves` plus the `approvals` mirror, so the request reaches the office's approvals queue.
class StaffApplyLeaveScreen extends StatelessWidget {
  const StaffApplyLeaveScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<StaffLeaveFormBloc>(
    create: (_) => getIt<StaffLeaveFormBloc>(),
    child: DataView<StaffLeaveBloc, LeaveOverview>(
      create: () => getIt<StaffLeaveBloc>(),
      refreshable: false,
      builder: (context, o) => _Form(o: o),
    ),
  );
}

class _Form extends StatefulWidget {
  const _Form({required this.o});
  final LeaveOverview o;
  @override
  State<_Form> createState() => _FormState();
}

class _FormState extends State<_Form> {
  late String _type = widget.o.policy.types.first.type;
  late String _from = isoDay(Clock.now()), _to = isoDay(Clock.now());
  final _reason = TextEditingController();
  final _note = TextEditingController();
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _reason.dispose();
    _note.dispose();
    super.dispose();
  }

  LeaveDraft get _draft => LeaveDraft(type: _type, from: _from, to: _to, reason: _reason.text, note: _note.text);

  Future<void> _pick(bool from) async {
    final now = dates.today();
    final cur = DateTime.tryParse(from ? _from : _to) ?? now;
    final d = await showDatePicker(context: context, initialDate: cur, firstDate: now.subtract(const Duration(days: 30)), lastDate: now.add(const Duration(days: 365)));
    if (d == null) return;
    setState(() {
      if (from) {
        _from = isoDay(d);
        if (_to.compareTo(_from) < 0) _to = _from;
      } else {
        _to = isoDay(d).compareTo(_from) < 0 ? _from : isoDay(d);
      }
    });
  }

  void _submit() {
    final e = _draft.validate(widget.o);
    setState(() => _errors = e);
    if (e.isEmpty) context.read<StaffLeaveFormBloc>().add(ApplyStaffLeave(_draft));
  }

  Widget _error(String key) => _errors[key] == null
      ? const SizedBox.shrink()
      : Padding(padding: EdgeInsets.only(top: 4.h, bottom: 6.h), child: Text(_errors[key]!, style: T.small.copyWith(color: C.danger)));

  @override
  Widget build(BuildContext context) => BlocConsumer<StaffLeaveFormBloc, StaffLeaveFormState>(
    listener: (context, s) {
      if (s.error != null) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(SnackBar(behavior: SnackBarBehavior.floating, backgroundColor: C.danger, content: Text(s.error!)));
      }
      if (s.saved != null) {
        ScaffoldMessenger.of(context)
          ..hideCurrentSnackBar()
          ..showSnackBar(const SnackBar(behavior: SnackBarBehavior.floating, content: Text('Leave application sent for approval')));
        context.canPop() ? context.pop() : context.go(RoutePaths.leave);
      }
    },
    builder: (context, s) {
      final balance = widget.o.balance.where((b) => b.type.type == _type).firstOrNull;
      final days = _draft.days;
      return DetailScaffold(
        title: 'Apply for leave',
        subtitle: 'The office decides it from the approvals queue',
        fallbackRoute: RoutePaths.leave,
        body: ListView(
          padding: EdgeInsets.all(16.w),
          children: [
            Text('Leave type', style: T.smallStrong.copyWith(color: C.slate)),
            SizedBox(height: 8.h),
            AppChoiceChips(items: [for (final t in widget.o.policy.types) t.type], value: _type, onChanged: (v) => setState(() => _type = v)),
            if (balance != null) Padding(padding: EdgeInsets.only(top: 6.h), child: Text('${fmtDays(balance.left)} of ${balance.type.total} days available', style: T.small)),
            _error('type'),
            SizedBox(height: 16.h),
            Row(children: [
              Expanded(child: _DateTile('From', _from, () => _pick(true))),
              SizedBox(width: 10.w),
              Expanded(child: _DateTile('To', _to, () => _pick(false))),
            ]),
            SizedBox(height: 8.h),
            Text('$days working ${days == 1 ? 'day' : 'days'} (Sundays are not counted)', style: T.small),
            _error('from'),
            _error('to'),
            SizedBox(height: 16.h),
            AppTextField(key: const Key('leave_reason'), label: 'Reason', controller: _reason, maxLines: 4, hint: 'At least 10 characters. The office reads this.'),
            _error('reason'),
            AppTextField(key: const Key('leave_note'), label: 'Handover note (optional)', controller: _note, maxLines: 3, hint: 'Who covers your desk, pending work…'),
            _error('note'),
          ],
        ),
        bottom: AppButton('Submit request', key: const Key('leave_submit'), icon: Icons.send_rounded, busy: s.busy, onPressed: s.busy ? null : _submit),
      );
    },
  );
}

class _DateTile extends StatelessWidget {
  const _DateTile(this.label, this.date, this.onTap);
  final String label, date;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => AppSurfaceCard(
    onTap: onTap,
    semanticLabel: '$label $date',
    padding: EdgeInsets.all(12.w),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label.toUpperCase(), style: T.capsMuted),
      SizedBox(height: 4.h),
      Row(children: [
        Expanded(child: Text(fmtIsoDay(date), style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis)),
        Icon(Icons.calendar_month_rounded, size: 18.r, color: C.primary),
      ]),
    ]),
  );
}
