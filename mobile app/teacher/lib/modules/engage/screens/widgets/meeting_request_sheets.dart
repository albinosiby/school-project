import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../../design_system/design_system.dart';
import '../../../school/bloc/school_bloc.dart';
import '../../../school/models/school_models.dart';
import '../../../../utils/services/link_launcher.dart';
import '../../models/meeting_request_models.dart';
import 'engage_widgets.dart';
import 'meet_actions.dart' show showLinkFallback;

const _inPerson = 'In person', _online = 'Online';

/// Bottom sheet to schedule (or, for a Scheduled meeting, reschedule) a parent's request: in person with a place, or
/// online with a Google Meet link the teacher creates in the browser and pastes back. Returns null when dismissed.
Future<ScheduleDraft?> showScheduleRequestSheet(BuildContext context, MeetingRequest r) => showAppSheet<Object>(
  context,
  title: r.isScheduled ? 'Reschedule meeting' : 'Schedule meeting',
  subtitle: [
    'With ${r.parentName.isEmpty ? 'the parent' : r.parentName}',
    if (r.studentName.isNotEmpty) '${r.studentName}${r.classLabel.isEmpty ? '' : ' (${r.classLabel})'}',
  ].join(' • '),
  builder: (_) => _ScheduleForm(request: r),
).then((v) => v as ScheduleDraft?);

/// Bottom sheet to set up a meeting with a student's parents without a request (the Meetings FAB): class, student,
/// topic, then the same time and place fields as [showScheduleRequestSheet]. Returns null when dismissed.
Future<NewMeetingDraft?> showNewMeetingSheet(BuildContext context) => showAppSheet<Object>(
  context,
  title: 'Schedule meeting',
  subtitle: 'With a student\'s parents • they get a notification',
  builder: (_) => const _ScheduleForm(),
).then((v) => v as NewMeetingDraft?);

class _ScheduleForm extends StatefulWidget {
  const _ScheduleForm({this.request});

  /// The parent's request being scheduled; null sets up a new meeting (class, student and topic first).
  final MeetingRequest? request;
  @override
  State<_ScheduleForm> createState() => _ScheduleFormState();
}

class _ScheduleFormState extends State<_ScheduleForm> {
  final _form = GlobalKey<FormState>();
  late ScheduleDraft _d = widget.request == null
      ? ScheduleDraft.of(const MeetingRequest(id: ''), DateTime.now())
      : ScheduleDraft.of(widget.request!, DateTime.now());
  late final _room = TextEditingController(text: _d.room);
  late final _link = TextEditingController(text: _d.link);
  late final _note = TextEditingController(text: _d.note);
  final _agenda = TextEditingController();
  String? _timeError, _studentError;

  // new meeting only: the chosen class and student, and the student search
  String _classId = '', _query = '';
  Student? _student;

  bool get _isNew => widget.request == null;

  @override
  void dispose() {
    _agenda.dispose();
    _room.dispose();
    _link.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _createMeet() async {
    final ok = await launchExternal(Uri.parse(kMeetNew));
    if (!ok && mounted) await showLinkFallback(context, kMeetNew);
  }

  Future<void> _paste() async {
    final text = (await Clipboard.getData(Clipboard.kTextPlain))?.text?.trim() ?? '';
    if (text.isEmpty) {
      if (mounted) showNotice(context, 'Nothing to paste. Copy the Meet link first.');
      return;
    }
    setState(() => _link.text = text);
  }

  void _submit() {
    final draft = _d.copyWith(room: _room.text, link: _link.text, note: _note.text);
    final valid = _form.currentState?.validate() ?? false;
    if (!_isNew) {
      final errors = draft.errors(DateTime.now());
      setState(() => _timeError = errors['time']);
      if (!valid || errors.isNotEmpty) return;
      Navigator.pop(context, draft);
      return;
    }
    final meeting = NewMeetingDraft(
      classId: _classId,
      studentId: _student?.id ?? '',
      studentName: _student?.name ?? '',
      agenda: _agenda.text,
      schedule: draft,
    );
    final errors = meeting.errors(DateTime.now());
    setState(() {
      _timeError = errors['time'];
      _studentError = errors['student'];
    });
    if (!valid || errors.isNotEmpty) return;
    Navigator.pop(context, meeting);
  }

  void _pickClass(SchoolClass c) => setState(() {
    if (c.id == _classId) return;
    _classId = c.id;
    _student = null;
    _query = '';
    _studentError = null;
    if (_room.text.trim().isEmpty && c.room.isNotEmpty) _room.text = c.room;
  });

  /// Class chips, then the student (search + list, or the chosen one), then the topic.
  List<Widget> _whoFields(BuildContext context) {
    final school = context.watch<SchoolBloc>().state;
    final classes = school.classes;
    final labels = {for (final c in classes) classLabel(c): c};
    final q = _query.trim().toLowerCase();
    final students = [
      for (final st in school.studentsOf(_classId))
        if (q.isEmpty || st.name.toLowerCase().contains(q) || '${st.roll}' == q) st,
    ]..sort((a, b) => a.roll.compareTo(b.roll));
    final picked = _student;
    return [
      Text('Class', style: T.smallStrong.copyWith(color: C.slate)),
      SizedBox(height: 6.h),
      if (classes.isEmpty)
        Text('You have no classes yet.', style: T.small)
      else
        AppChoiceChips(
          dense: true,
          items: labels.keys.toList(),
          value: labels.entries.where((e) => e.value.id == _classId).firstOrNull?.key ?? '',
          onChanged: (v) => labels[v] == null ? null : _pickClass(labels[v]!),
        ),
      SizedBox(height: 14.h),
      Text('Student', style: T.smallStrong.copyWith(color: C.slate)),
      SizedBox(height: 6.h),
      if (picked != null)
        Container(
          padding: EdgeInsets.all(10.r),
          decoration: BoxDecoration(
            color: C.primarySoft,
            borderRadius: BorderRadius.circular(R.md),
            border: Border.all(color: C.panelBorder),
          ),
          child: Row(
            children: [
              Avatar(picked.name, size: 34),
              SizedBox(width: 10.w),
              Expanded(
                child: Text(
                  '${picked.name} • Roll ${picked.roll}',
                  style: T.bodyStrong,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              TextButton(
                onPressed: () => setState(() => _student = null),
                child: Text('Change', style: T.smallStrong.copyWith(color: C.primary)),
              ),
            ],
          ),
        )
      else if (_classId.isEmpty)
        Text('Choose a class first.', style: T.small)
      else ...[
        AppSearchField(hint: 'Search by name or roll number', onChanged: (v) => setState(() => _query = v)),
        SizedBox(height: 8.h),
        ConstrainedBox(
          constraints: BoxConstraints(maxHeight: 220.h),
          child: Container(
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(R.md),
              border: Border.all(color: C.border),
            ),
            child: students.isEmpty
                ? Padding(
                    padding: EdgeInsets.all(14.r),
                    child: Text('No student matches.', style: T.small),
                  )
                : ListView.separated(
                    shrinkWrap: true,
                    padding: EdgeInsets.zero,
                    itemCount: students.length,
                    separatorBuilder: (_, _) => Divider(height: 1, color: C.border),
                    itemBuilder: (_, i) {
                      final st = students[i];
                      return InkWell(
                        onTap: () => setState(() {
                          _student = st;
                          _studentError = null;
                        }),
                        child: Padding(
                          padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
                          child: Row(
                            children: [
                              Avatar(st.name, size: 30),
                              SizedBox(width: 10.w),
                              Expanded(
                                child: Text(st.name, style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                              ),
                              Text('Roll ${st.roll}', style: T.small),
                            ],
                          ),
                        ),
                      );
                    },
                  ),
          ),
        ),
      ],
      if (_studentError != null)
        Padding(
          padding: EdgeInsets.only(top: 6.h, left: 4.w),
          child: Text(_studentError!, style: T.small.copyWith(color: C.danger)),
        ),
      SizedBox(height: 14.h),
      AppTextField(
        label: 'Topic / agenda',
        hint: 'e.g. Progress in maths before the pre-boards',
        controller: _agenda,
        maxLines: 3,
        maxLength: kAgendaMax,
        validator: agendaError,
      ),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final durations = {...kMeetingDurations, _d.mins}.toList()..sort();
    return Form(
      key: _form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (_isNew) ..._whoFields(context),
          AppSegmented(
            track: true,
            items: const [_inPerson, _online],
            value: _d.isVirtual ? _online : _inPerson,
            onChanged: (v) =>
                setState(() => _d = _d.copyWith(mode: v == _online ? MeetingMode.virtual : MeetingMode.inPerson)),
          ),
          if (widget.request?.isRequested ?? false) ...[
            SizedBox(height: 8.h),
            Text('The parent asked for ${MeetingMode.label(widget.request!.mode).toLowerCase()}.', style: T.small),
          ],
          SizedBox(height: 14.h),
          DateTimeFields(
            date: _d.date,
            time: _d.time,
            year: true,
            firstDate: DateTime.now(),
            onDate: (v) => setState(() {
              _d = _d.copyWith(date: v);
              _timeError = null;
            }),
            onTime: (v) => setState(() {
              _d = _d.copyWith(time: v);
              _timeError = null;
            }),
          ),
          if (_timeError != null)
            Padding(
              padding: EdgeInsets.only(top: 6.h, left: 4.w),
              child: Text(_timeError!, style: T.small.copyWith(color: C.danger)),
            ),
          SizedBox(height: 14.h),
          Text('Duration', style: T.smallStrong.copyWith(color: C.slate)),
          SizedBox(height: 6.h),
          AppChoiceChips(
            dense: true,
            items: [for (final m in durations) '$m min'],
            value: '${_d.mins} min',
            onChanged: (v) => setState(() => _d = _d.copyWith(mins: int.parse(v.split(' ').first))),
          ),
          SizedBox(height: 16.h),
          if (!_d.isVirtual)
            AppTextField(
              key: const ValueKey('room'),
              label: 'Place / room',
              hint: 'e.g. Room 204, North Wing',
              controller: _room,
              maxLength: kRoomMax,
              validator: roomError,
            )
          else ...[
            AppTextField(
              key: const ValueKey('link'),
              label: 'Google Meet link',
              hint: 'https://meet.google.com/abc-defg-hij',
              controller: _link,
              keyboard: TextInputType.url,
              validator: meetLinkError,
              suffix: IconButton(
                tooltip: 'Paste link',
                icon: Icon(Icons.content_paste_rounded, size: 20.r, color: C.slate),
                onPressed: _paste,
              ),
            ),
            Container(
              padding: EdgeInsets.all(12.r),
              margin: EdgeInsets.only(bottom: 14.h),
              decoration: BoxDecoration(color: C.primarySoft, borderRadius: BorderRadius.circular(R.md)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Create a Meet opens Google Meet in your browser. Start a meeting for later, copy its link, '
                    'then come back and paste it above.',
                    style: T.small.copyWith(color: C.primaryDark),
                  ),
                  SizedBox(height: 10.h),
                  AppButton(
                    'Create a Meet',
                    icon: Icons.open_in_new_rounded,
                    kind: BtnKind.outline,
                    small: true,
                    expand: false,
                    onPressed: _createMeet,
                  ),
                ],
              ),
            ),
          ],
          AppTextField(
            label: 'Note to parent (optional)',
            hint: 'e.g. Please bring the report card',
            controller: _note,
            maxLines: 3,
            maxLength: kNoteMax,
          ),
          AppButton(
            (widget.request?.isScheduled ?? false) ? 'Update meeting' : 'Schedule meeting',
            icon: Icons.event_available_rounded,
            onPressed: _submit,
          ),
        ],
      ),
    );
  }
}

/// Bottom sheet asking for a reason (decline / cancel, required) or optional notes (mark done). Returns the trimmed
/// text, or null when dismissed.
Future<String?> showMeetingTextSheet(
  BuildContext context, {
  required String title,
  String? subtitle,
  required String label,
  String? hint,
  required String confirm,
  required String? Function(String?) validator,
  int maxLength = kReasonMax,
  bool danger = false,
}) => showAppSheet<String>(
  context,
  title: title,
  subtitle: subtitle,
  builder: (_) =>
      _TextForm(label: label, hint: hint, confirm: confirm, validator: validator, maxLength: maxLength, danger: danger),
);

class _TextForm extends StatefulWidget {
  const _TextForm({
    required this.label,
    this.hint,
    required this.confirm,
    required this.validator,
    required this.maxLength,
    required this.danger,
  });
  final String label, confirm;
  final String? hint;
  final String? Function(String?) validator;
  final int maxLength;
  final bool danger;
  @override
  State<_TextForm> createState() => _TextFormState();
}

class _TextFormState extends State<_TextForm> {
  final _form = GlobalKey<FormState>();
  final _c = TextEditingController();

  @override
  void dispose() {
    _c.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Form(
    key: _form,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        AppTextField(
          label: widget.label,
          hint: widget.hint,
          controller: _c,
          maxLines: 4,
          maxLength: widget.maxLength,
          validator: widget.validator,
        ),
        Row(
          children: [
            Expanded(
              child: AppButton('Back', kind: BtnKind.outline, onPressed: () => Navigator.pop(context)),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: AppButton(
                widget.confirm,
                kind: widget.danger ? BtnKind.danger : BtnKind.primary,
                onPressed: () {
                  if (_form.currentState?.validate() ?? false) Navigator.pop(context, _c.text.trim());
                },
              ),
            ),
          ],
        ),
      ],
    ),
  );
}
