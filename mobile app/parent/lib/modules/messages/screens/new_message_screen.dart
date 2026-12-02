import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/models/family_models.dart';
import '../bloc/new_message_bloc.dart';
import '../models/message_models.dart';
import 'widgets/contact_avatar.dart';

/// New message: pick who to write to (search + teacher / office list), the topic, then subject and message.
/// Send creates a thread and opens it; leaving with unsaved changes offers to keep a draft.
class NewMessageScreen extends StatelessWidget {
  const NewMessageScreen({super.key, this.contactId, this.draftId});
  final String? contactId, draftId;

  @override
  Widget build(BuildContext context) {
    final child = context.select<FamilyBloc, Child?>((b) => b.state.selected);
    if (child == null) {
      return const Scaffold(backgroundColor: C.surface, body: AppLoading());
    }
    return BlocProvider<NewMessageBloc>(
      key: ValueKey('new-message:${child.id}'),
      create: (_) => getIt<NewMessageBloc>()
        ..add(
          NewMessageStarted(child.id, draftId: draftId, contactId: contactId),
        ),
      child: _NewMessageView(child: child),
    );
  }
}

IconData _topicIcon(MessageCategory c) => switch (c) {
  MessageCategory.academic => Icons.menu_book_rounded,
  MessageCategory.leave => Icons.event_busy_rounded,
  MessageCategory.fees => Icons.receipt_long_rounded,
  MessageCategory.ptm => Icons.groups_rounded,
};

class _NewMessageView extends StatefulWidget {
  const _NewMessageView({required this.child});
  final Child child;

  @override
  State<_NewMessageView> createState() => _NewMessageViewState();
}

class _NewMessageViewState extends State<_NewMessageView> {
  final _form = GlobalKey<FormState>();
  final _to = TextEditingController();
  final _subject = TextEditingController();
  final _body = TextEditingController();
  String? _contactId;
  String? _draftId;
  MessageCategory _category = MessageCategory.academic;
  // Files kept from an older draft; new files cannot be attached here.
  final List<MessageAttachment> _files = [];
  String? _recipientError;
  bool _prefilled = false, _dirty = false, _leaving = false;

  @override
  void initState() {
    super.initState();
    for (final c in [_subject, _body]) {
      c.addListener(() {
        if (!_dirty && _prefilled) setState(() => _dirty = true);
      });
    }
  }

  @override
  void dispose() {
    _to.dispose();
    _subject.dispose();
    _body.dispose();
    super.dispose();
  }

  void _prefill(NewMessageState s) {
    if (_prefilled) return;
    final d = s.draft;
    _contactId = s.contactId;
    if (d != null) {
      _draftId = d.id;
      _category = d.category;
      _subject.text = d.subject;
      _body.text = d.body;
      _files.addAll(d.attachments);
    }
    _prefilled = true;
  }

  void _edit(VoidCallback f) => setState(() {
    f();
    _dirty = true;
  });

  void _select(MessageContact c) => _edit(() {
    _contactId = c.id;
    _recipientError = null;
    _to.clear();
    FocusScope.of(context).unfocus();
  });

  NewMessageRequest _request() => NewMessageRequest(
    childId: widget.child.id,
    contactId: _contactId ?? '',
    category: _category,
    subject: _subject.text,
    body: _body.text,
    attachments: List.of(_files),
    draftId: _draftId,
  );

  void _send() {
    final formOk = _form.currentState?.validate() ?? false;
    setState(
      () => _recipientError = _contactId == null
          ? 'Choose who to send this to'
          : null,
    );
    if (!formOk || _contactId == null) return;
    context.read<NewMessageBloc>().add(NewMessageSubmitted(_request()));
  }

  void _close() {
    _leaving = true;
    if (context.canPop()) {
      context.pop();
    } else {
      context.go(RoutePaths.messages);
    }
  }

  void _saveDraft() => context.read<NewMessageBloc>().add(
    NewMessageDraftSaved(
      MessageDraft(
        id: _draftId ?? '',
        childId: widget.child.id,
        contactId: _contactId,
        category: _category,
        subject: _subject.text.trim(),
        body: _body.text.trim(),
        attachments: List.of(_files),
        updatedAt: DateTime.now(),
      ),
    ),
  );

  Future<void> _leave() async {
    if (!_dirty) return _close();
    final choice = await showAppSheet<String>(
      context,
      title: 'Keep this message?',
      subtitle: 'Save it as a draft to finish later from Messages › Drafts.',
      builder: (ctx) => Row(
        children: [
          Expanded(
            child: AppButton(
              'Discard',
              kind: BtnKind.outline,
              onPressed: () => Navigator.pop(ctx, 'discard'),
            ),
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: AppButton(
              'Save draft',
              icon: Icons.save_outlined,
              onPressed: () => Navigator.pop(ctx, 'save'),
            ),
          ),
        ],
      ),
    );
    if (!mounted) return;
    if (choice == 'discard') _close();
    if (choice == 'save') _saveDraft();
  }

  void _onState(BuildContext context, NewMessageState s) {
    switch (s.submit) {
      case SubmitStatus.sent:
        final t = s.thread!;
        _leaving = true;
        AppDialogs.showSnackBar(
          context,
          message: 'Message sent to ${t.teacher}',
        );
        context.pushReplacement(
          RoutePaths.chatWith(t.id, teacher: t.teacher, role: t.role),
        );
      case SubmitStatus.draftSaved:
        AppDialogs.showSnackBar(context, message: 'Draft saved');
        _close();
      case SubmitStatus.failed:
        AppDialogs.showSnackBar(
          context,
          message: s.error ?? 'Could not send. Please try again.',
          isError: true,
        );
      default:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<NewMessageBloc, NewMessageState>(
      listenWhen: (a, b) => a.submit != b.submit,
      listener: _onState,
      builder: (context, state) {
        if (state.status == LoadStatus.loaded) _prefill(state);
        final busy = state.submit == SubmitStatus.sending;
        final ready = state.status == LoadStatus.loaded && !busy;
        return PopScope(
          canPop: !_dirty || _leaving,
          onPopInvokedWithResult: (didPop, _) {
            if (!didPop) _leave();
          },
          child: Scaffold(
            backgroundColor: C.surface,
            appBar: _Header(child: widget.child, onBack: _leave),
            body: switch (state.status) {
              LoadStatus.loading => const AppLoading(rows: 4),
              LoadStatus.error => AppErrorWidget(
                message: state.error ?? 'Could not load teachers.',
                onRetry: () => context.read<NewMessageBloc>().add(
                  NewMessageStarted(widget.child.id),
                ),
              ),
              LoadStatus.loaded => _buildForm(state),
            },
            bottomNavigationBar: SafeArea(
              child: Container(
                padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
                decoration: const BoxDecoration(
                  color: C.bg,
                  border: Border(top: BorderSide(color: C.border)),
                ),
                child: Row(
                  children: [
                    Expanded(
                      flex: 2,
                      child: AppButton(
                        'Save as draft',
                        key: const Key('new-message-draft'),
                        kind: BtnKind.outline,
                        onPressed: ready && _dirty ? _saveDraft : null,
                      ),
                    ),
                    SizedBox(width: 12.w),
                    Expanded(
                      flex: 3,
                      child: AppButton(
                        'Send',
                        key: const Key('new-message-send'),
                        icon: Icons.send_rounded,
                        busy: busy,
                        onPressed: state.status == LoadStatus.loaded
                            ? _send
                            : null,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }

  Widget _buildForm(NewMessageState state) {
    final contacts = state.contacts;
    final selected = contacts.where((c) => c.id == _contactId).firstOrNull;
    final query = _to.text.trim();
    final shown = contacts.where((c) => c.matches(query)).toList();
    final teachers = shown.where((c) => c.kind.isPerson).toList();
    final offices = shown.where((c) => !c.kind.isPerson).toList();
    return Form(
      key: _form,
      child: Align(
        alignment: Alignment.topCenter,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 680),
          // A plain scroll view (not a lazy ListView) so every field is built and validated on Send.
          child: SingleChildScrollView(
            key: const Key('new-message-form'),
            padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 24.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _Label(
                  'To',
                  trailing: _recipientError == null
                      ? null
                      : Text(
                          _recipientError!,
                          style: T.small.copyWith(color: C.danger),
                        ),
                ),
                if (selected != null)
                  _RecipientCard(
                    contact: selected,
                    onChange: () => _edit(() => _contactId = null),
                  )
                else
                  _Panel(
                    error: _recipientError != null,
                    padding: EdgeInsets.fromLTRB(12.w, 12.h, 12.w, 6.h),
                    children: [
                      _SearchBox(
                        controller: _to,
                        onChanged: (_) => setState(() {}),
                      ),
                      if (shown.isEmpty)
                        Padding(
                          padding: EdgeInsets.symmetric(vertical: 18.h),
                          child: Text(
                            'No teacher or office matches "$query"',
                            textAlign: TextAlign.center,
                            style: T.small,
                          ),
                        ),
                      if (teachers.isNotEmpty) ...[
                        _GroupLabel('Teachers'),
                        for (final c in teachers)
                          _ContactRow(contact: c, onTap: () => _select(c)),
                      ],
                      if (offices.isNotEmpty) ...[
                        _GroupLabel('School office'),
                        for (final c in offices)
                          _ContactRow(contact: c, onTap: () => _select(c)),
                      ],
                    ],
                  ),
                SizedBox(height: 22.h),
                const _Label('Topic'),
                Wrap(
                  spacing: 8.w,
                  runSpacing: 8.h,
                  children: [
                    for (final c in MessageCategory.values)
                      _TopicChip(
                        label: c.label,
                        icon: _topicIcon(c),
                        selected: c == _category,
                        onTap: () => _edit(() => _category = c),
                      ),
                  ],
                ),
                SizedBox(height: 22.h),
                const _Label('Message'),
                _Panel(
                  padding: EdgeInsets.fromLTRB(16.w, 4.h, 16.w, 12.h),
                  children: [
                    TextFormField(
                      key: const Key('new-message-subject'),
                      controller: _subject,
                      maxLength: NewMessageRequest.subjectMax,
                      validator: NewMessageRequest.validateSubject,
                      textInputAction: TextInputAction.next,
                      textCapitalization: TextCapitalization.sentences,
                      style: T.h3,
                      decoration: _bare('Subject'),
                    ),
                    const Divider(height: 1, color: C.border),
                    TextFormField(
                      key: const Key('new-message-body'),
                      controller: _body,
                      minLines: 7,
                      maxLines: 14,
                      validator: NewMessageRequest.validateBody,
                      textCapitalization: TextCapitalization.sentences,
                      style: T.body.copyWith(color: C.onSurface, height: 1.55),
                      decoration: _bare(
                        selected == null
                            ? 'Write your message…'
                            : 'Write your message to ${selected.shortName}…',
                      ),
                    ),
                    for (final f in _files) ...[
                      SizedBox(height: 8.h),
                      AppFileChip(
                        name: f.name,
                        size: f.sizeLabel,
                        sub: 'From your draft',
                        trailing: IconButton(
                          tooltip: 'Remove ${f.name}',
                          onPressed: () => _edit(() => _files.remove(f)),
                          icon: Icon(
                            Icons.close_rounded,
                            size: 18.r,
                            color: C.slate,
                          ),
                        ),
                      ),
                    ],
                    SizedBox(height: 6.h),
                    Align(
                      alignment: Alignment.centerRight,
                      child: ValueListenableBuilder(
                        valueListenable: _body,
                        builder: (_, v, _) {
                          final n = v.text.trim().length;
                          return Text(
                            '$n/${NewMessageRequest.bodyMax}',
                            style: T.small.copyWith(
                              color: n > NewMessageRequest.bodyMax
                                  ? C.danger
                                  : C.muted,
                            ),
                          );
                        },
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 14.h),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.notifications_active_outlined,
                      size: 16.r,
                      color: C.muted,
                    ),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Text(
                        'Replies appear in Messages and you get a notification.',
                        style: T.small,
                      ),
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

  InputDecoration _bare(String hint) => InputDecoration(
    hintText: hint,
    hintStyle: T.body.copyWith(color: C.muted),
    filled: false,
    isDense: true,
    counterText: '',
    border: InputBorder.none,
    enabledBorder: InputBorder.none,
    focusedBorder: InputBorder.none,
    errorBorder: InputBorder.none,
    focusedErrorBorder: InputBorder.none,
    contentPadding: EdgeInsets.symmetric(vertical: 14.h),
  );
}

class _Header extends StatelessWidget implements PreferredSizeWidget {
  const _Header({required this.child, required this.onBack});
  final Child child;
  final VoidCallback onBack;

  @override
  Size get preferredSize => Size.fromHeight(64.h);

  @override
  Widget build(BuildContext context) => SafeArea(
    bottom: false,
    child: Container(
      height: 64.h,
      padding: EdgeInsets.symmetric(horizontal: 8.w),
      decoration: const BoxDecoration(
        color: C.bg,
        border: Border(bottom: BorderSide(color: C.border)),
      ),
      child: Row(
        children: [
          IconButton(
            key: const Key('new-message-back'),
            tooltip: 'Back',
            onPressed: onBack,
            icon: Icon(Icons.arrow_back_rounded, color: C.ink, size: 24.r),
          ),
          SizedBox(width: 4.w),
          Expanded(
            child: Column(
              mainAxisAlignment: MainAxisAlignment.center,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'New message',
                  style: T.h2,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                Text(
                  'About ${child.firstName} · ${child.className}',
                  style: T.small,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

class _Label extends StatelessWidget {
  const _Label(this.text, {this.trailing});
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(left: 2.w, bottom: 8.h),
    child: Row(
      children: [
        Expanded(child: Text(text.toUpperCase(), style: T.capsMuted)),
        ?trailing,
      ],
    ),
  );
}

class _GroupLabel extends StatelessWidget {
  const _GroupLabel(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(4.w, 14.h, 4.w, 4.h),
    child: Text(text, style: T.smallStrong.copyWith(color: C.slate)),
  );
}

class _Panel extends StatelessWidget {
  const _Panel({required this.children, this.padding, this.error = false});
  final List<Widget> children;
  final EdgeInsetsGeometry? padding;
  final bool error;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding ?? EdgeInsets.all(16.w),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.xl),
      border: Border.all(color: error ? C.danger : C.border),
      boxShadow: const [
        BoxShadow(color: C.cardShadow, blurRadius: 12, offset: Offset(0, 2)),
      ],
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: children,
    ),
  );
}

class _SearchBox extends StatelessWidget {
  const _SearchBox({required this.controller, required this.onChanged});
  final TextEditingController controller;
  final ValueChanged<String> onChanged;

  @override
  Widget build(BuildContext context) => TextField(
    key: const Key('new-message-to'),
    controller: controller,
    onChanged: onChanged,
    style: T.body.copyWith(color: C.ink),
    decoration: InputDecoration(
      hintText: 'Search teacher, subject or office',
      hintStyle: T.body.copyWith(color: C.muted),
      prefixIcon: Icon(Icons.search_rounded, color: C.slate, size: 20.r),
      filled: true,
      fillColor: C.surface,
      isDense: true,
      contentPadding: EdgeInsets.symmetric(vertical: 12.h),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(R.lg),
        borderSide: const BorderSide(color: C.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(R.lg),
        borderSide: const BorderSide(color: C.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(R.lg),
        borderSide: const BorderSide(color: C.primary, width: 1.4),
      ),
    ),
  );
}

class _Badge extends StatelessWidget {
  const _Badge(this.contact);
  final MessageContact contact;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(toneOfKind(contact.kind));
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 2.h),
      decoration: BoxDecoration(
        color: c.bg,
        borderRadius: BorderRadius.circular(R.pill),
      ),
      child: Text(
        contact.badge,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: T.smallStrong.copyWith(color: c.fg, fontSize: 10.5.sp),
      ),
    );
  }
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({required this.contact, required this.onTap});
  final MessageContact contact;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: '${contact.name}, ${contact.role}',
    excludeSemantics: true,
    child: InkWell(
      key: ValueKey('contact-${contact.id}'),
      borderRadius: BorderRadius.circular(R.lg),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 8.h),
        child: Row(
          children: [
            ContactAvatar(
              name: contact.name,
              kind: contact.kind,
              size: 42,
              online: contact.online,
            ),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    contact.name,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: T.bodyStrong,
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    contact.role,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: T.small,
                  ),
                ],
              ),
            ),
            if (contact.badge.isNotEmpty) ...[
              SizedBox(width: 8.w),
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: 110.w),
                child: _Badge(contact),
              ),
            ],
            SizedBox(width: 4.w),
            Icon(Icons.chevron_right_rounded, color: C.muted, size: 20.r),
          ],
        ),
      ),
    ),
  );
}

class _RecipientCard extends StatelessWidget {
  const _RecipientCard({required this.contact, required this.onChange});
  final MessageContact contact;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => Container(
    key: const Key('new-message-recipient'),
    padding: EdgeInsets.fromLTRB(14.w, 12.h, 6.w, 12.h),
    decoration: BoxDecoration(
      color: C.primarySoft,
      borderRadius: BorderRadius.circular(R.xl),
      border: Border.all(color: C.panelBorder),
    ),
    child: Row(
      children: [
        ContactAvatar(
          name: contact.name,
          kind: contact.kind,
          size: 46,
          online: contact.online,
        ),
        SizedBox(width: 12.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                contact.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: T.h3,
              ),
              SizedBox(height: 2.h),
              Text(
                contact.role,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: T.small,
              ),
              if (contact.badge.isNotEmpty) ...[
                SizedBox(height: 6.h),
                _Badge(contact),
              ],
            ],
          ),
        ),
        TextButton(
          key: const Key('new-message-change'),
          onPressed: onChange,
          child: Text(
            'Change',
            style: T.smallStrong.copyWith(color: C.primary, fontSize: 13.sp),
          ),
        ),
      ],
    ),
  );
}

class _TopicChip extends StatelessWidget {
  const _TopicChip({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    child: Material(
      color: selected ? C.primary : C.bg,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(R.pill),
        side: BorderSide(color: selected ? C.primary : C.border),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(R.pill),
        onTap: onTap,
        child: Padding(
          padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 10.h),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 16.r, color: selected ? Colors.white : C.slate),
              SizedBox(width: 6.w),
              Text(
                label,
                style: T.smallStrong.copyWith(
                  fontSize: 13.sp,
                  color: selected ? Colors.white : C.ink,
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}
