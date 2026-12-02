import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../../design_system/design_system.dart';
import '../../../teachers/models/teacher_models.dart';
import '../../bloc/ptm_action_bloc.dart';
import '../../bloc/ptm_events.dart';
import '../../bloc/ptm_states.dart';
import '../../models/ptm_models.dart';

/// Opens the "Request a meeting" sheet, with [teacherId] preselected when given. Needs a [PtmActionBloc] above
/// [context].
Future<void> showPtmRequestSheet(
  BuildContext context, {
  required PtmData data,
  required String childId,
  String? teacherId,
}) {
  final bloc = context.read<PtmActionBloc>()..add(const ResetPtmAction());
  return showAppSheet<void>(
    context,
    title: 'Request a Meeting',
    subtitle: 'Tell the teacher what you would like to discuss. They will set the time.',
    builder: (_) => BlocProvider.value(
      value: bloc,
      child: PtmRequestForm(data: data, childId: childId, teacherId: teacherId),
    ),
  );
}

class PtmRequestForm extends StatefulWidget {
  const PtmRequestForm({super.key, required this.data, required this.childId, this.teacherId});
  final PtmData data;
  final String childId;
  final String? teacherId;

  @override
  State<PtmRequestForm> createState() => _PtmRequestFormState();
}

class _PtmRequestFormState extends State<PtmRequestForm> {
  late String? _teacherId = widget.data.teacher(widget.teacherId ?? '') == null ? null : widget.teacherId;
  MeetingMode _mode = MeetingMode.inPerson;
  final _agenda = TextEditingController();
  final _preferred = TextEditingController();

  Teacher? get _teacher => _teacherId == null ? null : widget.data.teacher(_teacherId!);

  @override
  void dispose() {
    _agenda.dispose();
    _preferred.dispose();
    super.dispose();
  }

  Future<void> _pickTeacher() async {
    final t = await showPickSheet<Teacher>(
      context,
      title: 'Choose a teacher',
      items: widget.data.teachers,
      label: (t) => t.name,
      sub: (t) => [t.isClassTeacher ? 'Class teacher' : '', t.subject].where((s) => s.isNotEmpty).join(' • '),
      selected: _teacher,
    );
    if (t != null) setState(() => _teacherId = t.id);
  }

  void _submit() => context.read<PtmActionBloc>().add(
    RequestPtm(
      childId: widget.childId,
      teacherId: _teacherId,
      mode: _mode,
      agenda: _agenda.text,
      preferred: _preferred.text,
    ),
  );

  Widget _error(String? text) => text == null
      ? const SizedBox.shrink()
      : Padding(
          padding: EdgeInsets.only(top: 6.h),
          child: Text(text, style: T.small.copyWith(color: C.danger)),
        );

  Widget _fieldError(String? text) =>
      text == null ? const SizedBox.shrink() : Transform.translate(offset: Offset(0, -10.h), child: _error(text));

  @override
  Widget build(BuildContext context) => BlocConsumer<PtmActionBloc, PtmActionState>(
    listenWhen: (a, b) => a.status != b.status && b.status == PtmActionStatus.success && b.action == PtmAction.request,
    listener: (context, state) => Navigator.of(context).pop(),
    builder: (context, state) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text('TEACHER', style: T.capsMuted),
        SizedBox(height: 6.h),
        AppPickTile(
          key: const Key('ptm-teacher'),
          icon: Icons.person_outline_rounded,
          caption: _teacher == null ? null : teacherRoleOf(_teacher),
          label: _teacher?.name ?? 'Choose a teacher',
          onTap: _pickTeacher,
        ),
        _error(state.errors['teacher']),
        SizedBox(height: 16.h),
        Text('MEETING MODE', style: T.capsMuted),
        SizedBox(height: 8.h),
        AppSegmented(
          key: const Key('ptm-mode'),
          items: [for (final m in MeetingMode.values) m.label],
          value: _mode.label,
          track: true,
          onChanged: (v) => setState(() => _mode = MeetingMode.values.firstWhere((m) => m.label == v)),
        ),
        SizedBox(height: 16.h),
        AppTextField(
          key: const Key('ptm-agenda'),
          label: 'Agenda',
          controller: _agenda,
          hint: 'What would you like to discuss?',
          maxLines: 4,
          maxLength: PtmActionBloc.maxAgenda,
        ),
        _fieldError(state.errors['agenda']),
        AppTextField(
          key: const Key('ptm-preferred'),
          label: 'Preferred days / times (optional)',
          controller: _preferred,
          hint: 'e.g. Weekday after 3 pm',
          maxLength: PtmActionBloc.maxPreferred,
        ),
        _fieldError(state.errors['preferred']),
        const AppInfoTile(
          icon: Icons.event_available_rounded,
          iconColor: C.primary,
          label: 'WHAT HAPPENS NEXT',
          value: 'The teacher sets the date and time, and a room or a Google Meet link. You will get a notification.',
        ),
        if (state.error != null) _error(state.error),
        SizedBox(height: 16.h),
        AppButton('Send Request', icon: Icons.send_rounded, busy: state.submitting, onPressed: _submit),
      ],
    ),
  );
}
