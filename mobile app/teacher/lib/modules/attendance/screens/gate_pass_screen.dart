import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/data_store.dart';
import '../../school/bloc/school_bloc.dart';
import '../models/attendance_models.dart';
import 'widgets/att_widgets.dart';

/// Teacher Gate Pass screen (`/gate-pass`, DATA_CONTRACT §20.2).
/// Visible only when `school/school.gatePass` is true.
class GatePassScreen extends StatefulWidget {
  const GatePassScreen({super.key});
  @override
  State<GatePassScreen> createState() => _GatePassScreenState();
}

class _GatePassScreenState extends State<GatePassScreen> {
  final _db = getIt<DataStore>();
  StreamSubscription<void>? _sub;

  @override
  void initState() {
    super.initState();
    _sub = _db.watch({'gate_passes', 'me'}).listen((_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _sub?.cancel();
    super.dispose();
  }

  Future<void> _openForm([Rec? existing]) async {
    final res = await showAppSheet<Rec>(
      context,
      title: existing == null ? 'Request Gate Pass' : 'Edit Gate Pass',
      builder: (ctx) => _GatePassForm(existing: existing),
    );
    if (res == null || !mounted) return;
    final me = _db.doc('me');
    final name = '${me['name'] ?? ''}'.trim();
    if (existing == null) {
      _db.add('gate_passes', {
        ...res,
        if (name.isNotEmpty) 'name': name,
        'at': DateTime.now().toIso8601String(),
      });
      toast(context, 'Gate pass request sent');
    } else {
      _db.update('gate_passes', '${existing['id']}', res);
      toast(context, 'Gate pass updated');
    }
  }

  Future<void> _withdraw(Rec row) async {
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Withdraw gate pass?',
      message: '${row['date']} • ${t12('${row['time'] ?? ''}')}',
      confirm: 'Withdraw',
      danger: true,
    );
    if (!ok || !mounted) return;
    _db.remove('gate_passes', '${row['id']}');
    toast(context, 'Gate pass withdrawn');
  }

  @override
  Widget build(BuildContext context) {
    final teacher = context.watch<SchoolBloc>().state.teacher;
    final enabled = teacher?.gatePass == true || _db.doc('me')['gatePass'] == true;
    if (!enabled) {
      return const DetailScaffold(
        title: 'Gate Pass',
        fallbackRoute: RoutePaths.more,
        body: Center(
          child: AppEmptyState(
            'Gate pass requests are turned off',
            hint: 'Ask your school office to enable gate pass in Settings.',
            icon: Icons.exit_to_app_rounded,
          ),
        ),
      );
    }

    final rows = _db.list('gate_passes');
    return DetailScaffold(
      title: 'Gate Pass',
      subtitle: 'Permission to leave campus during school hours',
      fallbackRoute: RoutePaths.more,
      bottom: AppButton('Request Gate Pass', icon: Icons.add_rounded, onPressed: () => _openForm()),
      body: rows.isEmpty
          ? const Center(
              child: AppEmptyState(
                'No gate pass requests yet',
                hint: 'Request a gate pass when you need to step out during school hours.',
                icon: Icons.exit_to_app_rounded,
              ),
            )
          : AttBody(
              children: [
                for (final r in rows) _PassCard(row: r, onEdit: () => _openForm(r), onWithdraw: () => _withdraw(r)),
              ],
            ),
    );
  }
}

class _PassCard extends StatelessWidget {
  const _PassCard({required this.row, required this.onEdit, required this.onWithdraw});
  final Rec row;
  final VoidCallback onEdit, onWithdraw;

  @override
  Widget build(BuildContext context) {
    final status = '${row['status'] ?? 'Pending'}';
    final pending = status == 'Pending';
    final time = '${row['time'] ?? ''}';
    final ret = '${row['returnTime'] ?? ''}';
    final note = '${row['decisionNote'] ?? ''}';
    return AppCard(
      margin: EdgeInsets.only(bottom: 10.h),
      radius: R.lg,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              IconTile(Icons.exit_to_app_rounded, tone: toneForStatus(status), size: 38),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('${row['date'] ?? ''}', style: T.bodyStrong),
                    Text(
                      '${t12(time)}${ret.isNotEmpty ? ' – ${t12(ret)}' : ' • Not returning'}',
                      style: T.small,
                    ),
                  ],
                ),
              ),
              Pill(status, tone: toneForStatus(status)),
            ],
          ),
          SizedBox(height: 10.h),
          Text('${row['reason'] ?? ''}', style: T.body),
          if (note.isNotEmpty) ...[
            SizedBox(height: 8.h),
            Text('Note: $note', style: T.small.copyWith(color: status == 'Rejected' ? C.danger : C.slate)),
          ],
          if (pending) ...[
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
  final Rec? existing;
  @override
  State<_GatePassForm> createState() => _GatePassFormState();
}

class _GatePassFormState extends State<_GatePassForm> {
  late String date = '${widget.existing?['date'] ?? dkey(todayDate())}';
  late String time = '${widget.existing?['time'] ?? '13:00'}';
  late String returnTime = '${widget.existing?['returnTime'] ?? ''}';
  late final TextEditingController reason = TextEditingController(text: '${widget.existing?['reason'] ?? ''}');
  String? err;

  @override
  void dispose() {
    reason.dispose();
    super.dispose();
  }

  String _fmtHm(TimeOfDay t) => '${two(t.hour)}:${two(t.minute)}';
  TimeOfDay _parseHm(String s, TimeOfDay fallback) {
    final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch(s);
    if (m == null) return fallback;
    return TimeOfDay(hour: int.parse(m.group(1)!).clamp(0, 23), minute: int.parse(m.group(2)!).clamp(0, 59));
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
      AppPickTile(
        icon: Icons.calendar_today_outlined,
        caption: 'DATE',
        label: date,
        onTap: () async {
          final d = await pickDate(context, date, first: todayDate());
          if (d != null) setState(() => date = d);
        },
      ),
      SizedBox(height: 10.h),
      Row(
        children: [
          Expanded(
            child: AppPickTile(
              icon: Icons.schedule_rounded,
              caption: 'LEAVING TIME',
              label: t12(time),
              onTap: () => _pickTime(returning: false),
            ),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: AppPickTile(
              icon: Icons.update_rounded,
              caption: 'RETURN (OPTIONAL)',
              label: returnTime.isEmpty ? 'Not returning' : t12(returnTime),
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
      SizedBox(height: 10.h),
      const CapsLabel('Reason'),
      TextField(
        controller: reason,
        maxLines: 3,
        maxLength: 500,
        decoration: InputDecoration(hintText: 'Briefly explain why you need to leave campus', errorText: err),
        onChanged: (_) => setState(() => err = null),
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
          Navigator.pop(context, {'date': date, 'time': time, 'returnTime': returnTime, 'reason': r});
        },
      ),
    ],
  );
}
