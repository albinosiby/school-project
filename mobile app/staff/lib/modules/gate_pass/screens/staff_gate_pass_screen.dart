import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../../utils/helpers/date_helper.dart' as dates;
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

class StaffGatePassScreen extends StatelessWidget {
  const StaffGatePassScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = getIt<IGatePassRepository>();
    return StreamBuilder<bool>(
      stream: repo.watchEnabled(),
      builder: (context, enSnap) {
        if (enSnap.connectionState == ConnectionState.waiting) {
          return const DetailScaffold(title: 'Gate pass', fallbackRoute: RoutePaths.home, body: AppLoading());
        }
        if (enSnap.data != true) {
          return const DetailScaffold(
            title: 'Gate pass',
            fallbackRoute: RoutePaths.home,
            body: Center(
              child: AppEmptyState(
                'Gate pass requests are turned off',
                hint: 'Ask the school office to enable gate pass requests in Settings.',
                icon: Icons.exit_to_app_rounded,
              ),
            ),
          );
        }

        return DetailScaffold(
          title: 'Gate pass',
          subtitle: 'Leave campus during school hours',
          fallbackRoute: RoutePaths.home,
          bottom: AppButton(
            'Request gate pass',
            icon: Icons.add_rounded,
            onPressed: () => _openForm(context, repo),
          ),
          body: StreamBuilder<List<StaffGatePass>>(
            stream: repo.watchPasses(),
            builder: (context, snap) {
              if (snap.connectionState == ConnectionState.waiting) return const AppLoading();
              final rows = snap.data ?? const [];
              if (rows.isEmpty) {
                return const Center(
                  child: AppEmptyState(
                    'No gate pass requests yet',
                    hint: 'Tap "Request gate pass" when you need to step out during school hours.',
                    icon: Icons.exit_to_app_rounded,
                  ),
                );
              }
              return ListView(
                padding: EdgeInsets.all(16.w),
                children: [
                  for (final r in rows)
                    Padding(
                      padding: EdgeInsets.only(bottom: 10.h),
                      child: AppEntryCard(
                        icon: Icons.exit_to_app_rounded,
                        tone: _statusTone(r.status),
                        title: fmtIsoDay(r.date),
                        meta: '${_clock12(r.time)}${r.returnTime.isNotEmpty ? ' – ${_clock12(r.returnTime)}' : ' · Not returning'}',
                        body: [
                          r.reason,
                          if (r.decisionNote.isNotEmpty) 'Office: ${r.decisionNote}',
                        ].where((e) => e.isNotEmpty).join('\n'),
                        badge: Pill(r.status, tone: _statusTone(r.status)),
                        footer: [
                          if (r.isPending) ...[
                            TextButton(onPressed: () => _openForm(context, repo, existing: r), child: const Text('Edit')),
                            TextButton(
                              onPressed: () => _withdraw(context, repo, r),
                              child: Text('Withdraw', style: T.smallStrong.copyWith(color: C.danger)),
                            ),
                          ],
                        ],
                      ),
                    ),
                ],
              );
            },
          ),
        );
      },
    );
  }

  Future<void> _openForm(BuildContext context, IGatePassRepository repo, {StaffGatePass? existing}) async {
    final res = await showAppSheet<Map<String, String>>(
      context,
      title: existing == null ? 'Request gate pass' : 'Edit gate pass',
      builder: (_) => _GatePassForm(existing: existing),
    );
    if (res == null || !context.mounted) return;
    try {
      if (existing == null) {
        await repo.createPass(date: res['date']!, time: res['time']!, returnTime: res['returnTime'] ?? '', reason: res['reason']!);
        if (context.mounted) AppDialogs.showSnackBar(context, message: 'Gate pass request sent');
      } else {
        await repo.updatePass(existing, date: res['date']!, time: res['time']!, returnTime: res['returnTime'] ?? '', reason: res['reason']!);
        if (context.mounted) AppDialogs.showSnackBar(context, message: 'Gate pass updated');
      }
    } catch (e) {
      if (context.mounted) AppDialogs.showSnackBar(context, message: 'Could not save gate pass: $e');
    }
  }

  Future<void> _withdraw(BuildContext context, IGatePassRepository repo, StaffGatePass pass) async {
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Withdraw gate pass?',
      message: '${fmtIsoDay(pass.date)} · ${_clock12(pass.time)}',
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

class _GatePassForm extends StatefulWidget {
  const _GatePassForm({this.existing});
  final StaffGatePass? existing;
  @override
  State<_GatePassForm> createState() => _GatePassFormState();
}

class _GatePassFormState extends State<_GatePassForm> {
  late String date = widget.existing?.date ?? isoDay(Clock.now());
  late String time = widget.existing?.time ?? '13:00';
  late String returnTime = widget.existing?.returnTime ?? '';
  late final TextEditingController reason = TextEditingController(text: widget.existing?.reason ?? '');
  String? err;

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  String _fmtHm(TimeOfDay t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';
  TimeOfDay _parseHm(String s, TimeOfDay fallback) {
    final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(s);
    if (m == null) return fallback;
    return TimeOfDay(hour: int.parse(m.group(1)!).clamp(0, 23), minute: int.parse(m.group(2)!).clamp(0, 59));
  }

  Future<void> _pickDate() async {
    final now = dates.today();
    final init = DateTime.tryParse(date) ?? now;
    final d = await showDatePicker(context: context, initialDate: init.isBefore(now) ? now : init, firstDate: now, lastDate: now.add(const Duration(days: 180)));
    if (d != null) setState(() => date = isoDay(d));
  }

  Future<void> _pickTime({required bool returning}) async {
    final init = _parseHm(returning ? (returnTime.isEmpty ? time : returnTime) : time, const TimeOfDay(hour: 13, minute: 0));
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
      AppPickTile(icon: Icons.calendar_today_outlined, caption: 'DATE', label: fmtIsoDay(date), onTap: _pickDate),
      SizedBox(height: 10.h),
      Row(
        children: [
          Expanded(child: AppPickTile(icon: Icons.schedule_rounded, caption: 'LEAVING', label: _clock12(time), onTap: () => _pickTime(returning: false))),
          SizedBox(width: 8.w),
          Expanded(child: AppPickTile(icon: Icons.update_rounded, caption: 'RETURN (OPT.)', label: returnTime.isEmpty ? 'Not returning' : _clock12(returnTime), onTap: () => _pickTime(returning: true))),
        ],
      ),
      if (returnTime.isNotEmpty)
        Align(
          alignment: Alignment.centerRight,
          child: TextButton(onPressed: () => setState(() => returnTime = ''), child: const Text('Clear return time')),
        ),
      SizedBox(height: 10.h),
      TextField(
        controller: reason,
        maxLines: 3,
        maxLength: 500,
        decoration: InputDecoration(labelText: 'Reason *', hintText: 'Briefly explain why you need to leave campus', errorText: err),
        onChanged: (_) => setState(() => err = null),
      ),
      SizedBox(height: 12.h),
      AppButton(
        widget.existing == null ? 'Send request' : 'Save changes',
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
          Navigator.pop(context, {'date': date, 'time': time, 'returnTime': returnTime, 'reason': r});
        },
      ),
    ],
  );
}
