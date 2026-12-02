import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/clock.dart';
import '../../bloc/staff_attendance_bloc.dart';

/// New (or edit a Pending) correction request: the day, which punch, the right time and why.
Future<void> showRegularizationSheet(BuildContext context, StaffAttendanceActionBloc action, {Regularization? editing}) => showAppSheet<void>(
  context,
  title: editing == null ? 'Request a correction' : 'Edit correction request',
  subtitle: 'The office checks it and fixes the day in the attendance register.',
  useRootNavigator: true,
  builder: (ctx) => _RegularizationForm(action: action, editing: editing),
);

class _RegularizationForm extends StatefulWidget {
  const _RegularizationForm({required this.action, this.editing});
  final StaffAttendanceActionBloc action;
  final Regularization? editing;
  @override
  State<_RegularizationForm> createState() => _RegularizationFormState();
}

class _RegularizationFormState extends State<_RegularizationForm> {
  late String _date = widget.editing?.date ?? isoDay(Clock.now());
  late String _type = widget.editing?.type ?? kRegularizationTypes.first;
  late final _time = TextEditingController(text: widget.editing?.time ?? '');
  late final _reason = TextEditingController(text: widget.editing?.reason ?? '');
  late final _note = TextEditingController(text: widget.editing?.note ?? '');
  Map<String, String> _errors = const {};

  @override
  void dispose() {
    _time.dispose();
    _reason.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = Clock.now();
    final d = await showDatePicker(context: context, initialDate: DateTime.tryParse(_date) ?? now, firstDate: now.subtract(const Duration(days: 90)), lastDate: now);
    if (d != null) setState(() => _date = isoDay(d));
  }

  Future<void> _pickTime() async {
    final m = minutesOf(_time.text);
    final t = await showTimePicker(context: context, initialTime: m == null ? const TimeOfDay(hour: 8, minute: 0) : TimeOfDay(hour: m ~/ 60, minute: m % 60));
    if (t != null) setState(() => _time.text = '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}');
  }

  void _submit() {
    final draft = RegularizationDraft(date: _date, type: _type, time: _time.text.trim(), reason: _reason.text, note: _note.text);
    final e = draft.validate(isoDay(Clock.now()));
    setState(() => _errors = e);
    if (e.isNotEmpty) return;
    widget.action.add(SaveRegularization(draft, id: widget.editing?.id));
    Navigator.pop(context);
  }

  Widget _error(String key) => _errors[key] == null
      ? const SizedBox.shrink()
      : Padding(padding: EdgeInsets.only(top: 4.h, bottom: 8.h), child: Text(_errors[key]!, style: T.small.copyWith(color: C.danger)));

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
    AppSurfaceCard(
      onTap: _pickDate,
      semanticLabel: 'Day to correct, $_date',
      padding: EdgeInsets.all(12.w),
      child: Row(children: [
        Icon(Icons.calendar_month_rounded, color: C.primary, size: 20.r),
        SizedBox(width: 10.w),
        Expanded(child: Text('Day: ${fmtIsoDay(_date)}', style: T.bodyStrong)),
        Text('Change', style: T.smallStrong.copyWith(color: C.primary)),
      ]),
    ),
    _error('date'),
    SizedBox(height: 12.h),
    Text('Which punch', style: T.smallStrong.copyWith(color: C.slate)),
    SizedBox(height: 8.h),
    AppChoiceChips(items: kRegularizationTypes, value: _type, onChanged: (v) => setState(() => _type = v)),
    _error('type'),
    SizedBox(height: 12.h),
    AppTextField(
      key: const Key('reg_time'),
      label: 'Correct time (HH:mm)',
      controller: _time,
      hint: '08:05',
      keyboard: TextInputType.datetime,
      suffix: IconButton(tooltip: 'Pick time', onPressed: _pickTime, icon: const Icon(Icons.schedule_rounded)),
    ),
    _error('time'),
    AppTextField(key: const Key('reg_reason'), label: 'Reason', controller: _reason, maxLines: 3, hint: 'Why the punch is missing or wrong'),
    _error('reason'),
    AppTextField(label: 'Note (optional)', controller: _note, maxLines: 2),
    SizedBox(height: 8.h),
    AppButton(widget.editing == null ? 'Send request' : 'Save changes', key: const Key('reg_submit'), icon: Icons.send_rounded, onPressed: _submit),
  ]);
}
