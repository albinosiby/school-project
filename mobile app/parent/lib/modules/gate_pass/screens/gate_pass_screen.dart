import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../models/gate_pass_models.dart';
import '../repositories/gate_pass_repository_interface.dart';

String _clock12(String hhmm) {
  final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(hhmm);
  if (m == null) return hhmm;
  final h = int.parse(m.group(1)!);
  return '${h % 12 == 0 ? 12 : h % 12}:${m.group(2)} ${h < 12 ? 'AM' : 'PM'}';
}

Tone _statusTone(String s) => switch (s) {
  'Approved' => Tone.success,
  'Rejected' => Tone.danger,
  _ => Tone.warning,
};

class GatePassScreen extends StatelessWidget {
  const GatePassScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = getIt<IGatePassRepository>();
    return StreamBuilder<bool>(
      stream: repo.watchEnabled(),
      builder: (context, enSnap) {
        if (enSnap.connectionState == ConnectionState.waiting) {
          return const ParentPageScaffold(
            title: 'Gate Pass',
            fallbackRoute: RoutePaths.more,
            body: Center(child: CircularProgressIndicator()),
          );
        }
        if (enSnap.data != true) {
          return const ParentPageScaffold(
            title: 'Gate Pass',
            fallbackRoute: RoutePaths.more,
            body: Center(
              child: AppEmptyState(
                'Gate pass requests are turned off',
                hint: 'The school office has not enabled gate pass requests yet.',
                icon: Icons.exit_to_app_rounded,
              ),
            ),
          );
        }
        final child = context.watch<FamilyBloc>().state.selected;
        if (child == null) {
          return const ParentPageScaffold(
            title: 'Gate Pass',
            fallbackRoute: RoutePaths.more,
            body: Center(child: AppEmptyState('No child selected', icon: Icons.person_outline_rounded)),
          );
        }

        return ParentPageScaffold(
          title: 'Gate Pass',
          subtitle: 'Early pickup & campus outpass',
          fallbackRoute: RoutePaths.more,
          bottom: AppButton(
            'Request Gate Pass',
            icon: Icons.add_rounded,
            onPressed: () => _openForm(context, repo, child.id),
          ),
          body: LayoutBuilder(
            builder: (context, box) => Column(
              children: [
                if (box.maxHeight >= 260) const ChildSwitcher(),
                Expanded(
                  child: StreamBuilder<List<GatePass>>(
                    stream: repo.watchPasses(child.id),
                    builder: (context, snap) {
                      if (snap.connectionState == ConnectionState.waiting) {
                        return const Center(child: CircularProgressIndicator());
                      }
                      final rows = snap.data ?? const [];
                      if (rows.isEmpty) {
                        return const Center(
                          child: AppEmptyState(
                            'No gate pass requests yet',
                            hint: 'Tap "Request Gate Pass" if your child needs to leave school early.',
                            icon: Icons.exit_to_app_rounded,
                          ),
                        );
                      }
                      return ListView(
                        padding: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 24.h),
                        children: [
                          for (final r in rows)
                            _PassCard(
                              pass: r,
                              onEdit: () => _openForm(context, repo, child.id, existing: r),
                              onWithdraw: () => _withdraw(context, repo, r),
                            ),
                        ],
                      );
                    },
                  ),
                ),
              ],
            ),
          ),
        );
      },
    );
  }

  Future<void> _openForm(BuildContext context, IGatePassRepository repo, String childId, {GatePass? existing}) async {
    final res = await showAppSheet<Map<String, String>>(
      context,
      title: existing == null ? 'Request Gate Pass' : 'Edit Gate Pass',
      builder: (_) => _GatePassForm(existing: existing),
    );
    if (res == null || !context.mounted) return;
    try {
      if (existing == null) {
        await repo.createPass(
          childId: childId,
          date: res['date']!,
          time: res['time']!,
          returnTime: res['returnTime'] ?? '',
          reason: res['reason']!,
          pickup: res['pickup'] ?? '',
          pickupPhone: res['pickupPhone'] ?? '',
        );
        if (context.mounted) AppDialogs.showSnackBar(context, message: 'Gate pass request sent');
      } else {
        await repo.updatePass(
          existing,
          date: res['date']!,
          time: res['time']!,
          returnTime: res['returnTime'] ?? '',
          reason: res['reason']!,
          pickup: res['pickup'] ?? '',
          pickupPhone: res['pickupPhone'] ?? '',
        );
        if (context.mounted) AppDialogs.showSnackBar(context, message: 'Gate pass updated');
      }
    } catch (e) {
      if (context.mounted) AppDialogs.showSnackBar(context, message: 'Could not save gate pass: $e');
    }
  }

  Future<void> _withdraw(BuildContext context, IGatePassRepository repo, GatePass pass) async {
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Withdraw gate pass?',
      message: '${pass.date} • ${_clock12(pass.time)}',
      confirm: 'Withdraw',
      danger: true,
    );
    if (!ok || !context.mounted) return;
    try {
      await repo.withdrawPass(pass.id);
      if (context.mounted) AppDialogs.showSnackBar(context, message: 'Gate pass withdrawn');
    } catch (e) {
      if (context.mounted) AppDialogs.showSnackBar(context, message: 'Could not withdraw: $e');
    }
  }
}

class _PassCard extends StatelessWidget {
  const _PassCard({required this.pass, required this.onEdit, required this.onWithdraw});
  final GatePass pass;
  final VoidCallback onEdit, onWithdraw;

  @override
  Widget build(BuildContext context) {
    final d = DateTime.tryParse(pass.date);
    final dateText = d != null ? DateFormat('EEE, d MMM yyyy').format(d) : pass.date;
    return AppCard(
      margin: EdgeInsets.only(bottom: 12.h),
      radius: R.xl,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              IconTile(Icons.exit_to_app_rounded, tone: _statusTone(pass.status), size: 38),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(dateText, style: T.bodyStrong),
                    Text(
                      '${_clock12(pass.time)}${pass.returnTime.isNotEmpty ? ' – ${_clock12(pass.returnTime)}' : ' • Not returning'}',
                      style: T.small,
                    ),
                  ],
                ),
              ),
              Pill(pass.status, tone: _statusTone(pass.status)),
            ],
          ),
          SizedBox(height: 10.h),
          Text(pass.reason, style: T.body),
          if (pass.pickup.isNotEmpty) ...[
            SizedBox(height: 6.h),
            Text(
              'Pickup: ${pass.pickup}${pass.pickupPhone.isNotEmpty ? ' (${pass.pickupPhone})' : ''}',
              style: T.small,
            ),
          ],
          if (pass.decisionNote.isNotEmpty) ...[
            SizedBox(height: 8.h),
            Text('Note: ${pass.decisionNote}', style: T.small.copyWith(color: pass.status == 'Rejected' ? C.danger : C.slate)),
          ],
          if (pass.isPending) ...[
            SizedBox(height: 8.h),
            Row(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                TextButton(onPressed: onEdit, child: const Text('Edit')),
                SizedBox(width: 6.w),
                TextButton(
                  onPressed: onWithdraw,
                  style: TextButton.styleFrom(foregroundColor: C.danger),
                  child: const Text('Withdraw'),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _GatePassForm extends StatefulWidget {
  const _GatePassForm({this.existing});
  final GatePass? existing;
  @override
  State<_GatePassForm> createState() => _GatePassFormState();
}

String _isoDay(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

class _GatePassFormState extends State<_GatePassForm> {
  late String date = widget.existing?.date ?? _isoDay(today());
  late String time = widget.existing?.time ?? '11:30';
  late String returnTime = widget.existing?.returnTime ?? '';
  late final TextEditingController reason = TextEditingController(text: widget.existing?.reason ?? '');
  late final TextEditingController pickup = TextEditingController(text: widget.existing?.pickup ?? '');
  late final TextEditingController pickupPhone = TextEditingController(text: widget.existing?.pickupPhone ?? '');
  String? err;

  @override
  void dispose() {
    reason.dispose();
    pickup.dispose();
    pickupPhone.dispose();
    super.dispose();
  }

  String _fmtHm(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  TimeOfDay _parseHm(String s, TimeOfDay fallback) {
    final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(s);
    if (m == null) return fallback;
    return TimeOfDay(hour: int.parse(m.group(1)!).clamp(0, 23), minute: int.parse(m.group(2)!).clamp(0, 59));
  }

  Future<void> _pickDate() async {
    final init = DateTime.tryParse(date) ?? today();
    final d = await showDatePicker(
      context: context,
      initialDate: init.isBefore(today()) ? today() : init,
      firstDate: today(),
      lastDate: plusDays(180),
    );
    if (d != null) setState(() => date = _isoDay(d));
  }

  Future<void> _pickTime({required bool returning}) async {
    final init = _parseHm(returning ? (returnTime.isEmpty ? time : returnTime) : time, const TimeOfDay(hour: 11, minute: 30));
    final picked = await showTimePicker(context: context, initialTime: init);
    if (picked == null) return;
    setState(() {
      if (returning) {
        returnTime = _fmtHm(picked);
      } else {
        time = _fmtHm(picked);
      }
      err = null;
    });
  }

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ListTile(
        contentPadding: EdgeInsets.zero,
        leading: const Icon(Icons.calendar_today_outlined),
        title: const Text('Date'),
        subtitle: Text(date),
        trailing: const Icon(Icons.chevron_right_rounded),
        onTap: _pickDate,
      ),
      Row(
        children: [
          Expanded(
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.schedule_rounded),
              title: const Text('Leaving'),
              subtitle: Text(_clock12(time)),
              onTap: () => _pickTime(returning: false),
            ),
          ),
          Expanded(
            child: ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.update_rounded),
              title: const Text('Return (opt.)'),
              subtitle: Text(returnTime.isEmpty ? 'Not returning' : _clock12(returnTime)),
              onTap: () => _pickTime(returning: true),
            ),
          ),
        ],
      ),
      if (returnTime.isNotEmpty)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(onPressed: () => setState(() => returnTime = ''), child: const Text('Clear return time')),
        ),
      TextField(
        controller: reason,
        maxLines: 3,
        maxLength: 500,
        decoration: InputDecoration(labelText: 'Reason *', hintText: 'e.g. Dentist appointment', errorText: err),
        onChanged: (_) => setState(() => err = null),
      ),
      SizedBox(height: 8.h),
      TextField(
        controller: pickup,
        maxLength: 160,
        decoration: const InputDecoration(labelText: 'Collected by (optional)', hintText: 'e.g. Father / Mother'),
      ),
      SizedBox(height: 8.h),
      TextField(
        controller: pickupPhone,
        maxLength: 30,
        keyboardType: TextInputType.phone,
        decoration: const InputDecoration(labelText: 'Pickup phone (optional)', hintText: 'Contact number'),
      ),
      SizedBox(height: 12.h),
      AppButton(
        widget.existing == null ? 'Send Request' : 'Save Changes',
        onPressed: () {
          final r = reason.text.trim();
          if (r.length < 3) {
            setState(() => err = 'Please enter at least 3 characters');
            return;
          }
          if (returnTime.isNotEmpty && returnTime.compareTo(time) <= 0) {
            setState(() => err = 'Return time must be after leaving time');
            return;
          }
          Navigator.pop(context, {
            'date': date,
            'time': time,
            'returnTime': returnTime,
            'reason': r,
            'pickup': pickup.text.trim(),
            'pickupPhone': pickupPhone.text.trim(),
          });
        },
      ),
    ],
  );
}
