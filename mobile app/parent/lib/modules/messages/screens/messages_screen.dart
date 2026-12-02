import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/models/family_models.dart';
import '../../family/screens/widgets/parent_tab_header.dart';
import '../bloc/messages_bloc.dart';
import '../models/message_models.dart';
import 'widgets/thread_tile.dart';

enum _Sort { recent, unreadFirst }

/// Messages tab (Figma 4): search, filter tabs, conversations (pinned first, unread badges, role tags),
/// drafts and the New Chat button.
class MessagesScreen extends StatelessWidget {
  const MessagesScreen({super.key});

  @override
  Widget build(BuildContext context) => Column(
    children: [
      const ParentTabHeader(
        title: 'Messages',
        subtitle: 'Teachers and the school office',
        icon: Icons.chat_bubble_outline_rounded,
        bell: false,
        avatar: false,
      ),
      Expanded(
        child: ChildDataView<MessagesBloc, MessagesOverview>(
          create: () => getIt<MessagesBloc>(),
          refreshable: false,
          builder: (context, data, child) =>
              _MessagesBody(data: data, child: child),
        ),
      ),
    ],
  );
}

class _MessagesBody extends StatefulWidget {
  const _MessagesBody({required this.data, required this.child});
  final MessagesOverview data;
  final Child child;

  @override
  State<_MessagesBody> createState() => _MessagesBodyState();
}

class _MessagesBodyState extends State<_MessagesBody> {
  final _search = TextEditingController();
  String _query = '';
  MessageFilter _filter = MessageFilter.all;
  _Sort _sort = _Sort.recent;

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  List<MessageThread> get _visible {
    final list = filterThreads(
      widget.data.threads,
      query: _query,
      filter: _filter,
    );
    if (_sort == _Sort.unreadFirst) {
      list.sort((a, b) {
        final u = (b.unread > 0 ? 1 : 0) - (a.unread > 0 ? 1 : 0);
        return u != 0 ? u : b.lastAt.compareTo(a.lastAt);
      });
    }
    return list;
  }

  void _open(MessageThread t) =>
      context.push(RoutePaths.chatWith(t.id, teacher: t.teacher, role: t.role));

  Future<void> _threadActions(MessageThread t) async {
    final bloc = context.read<MessagesBloc>();
    final action = await showAppSheet<String>(
      context,
      useRootNavigator: true,
      title: t.teacher,
      subtitle: t.subtitle,
      builder: (ctx) => Column(
        children: [
          _SheetAction(
            icon: t.pinned ? Icons.push_pin_outlined : Icons.push_pin_rounded,
            label: t.pinned ? 'Unpin conversation' : 'Pin to top',
            onTap: () => Navigator.pop(ctx, 'pin'),
          ),
          if (t.unread > 0)
            _SheetAction(
              icon: Icons.mark_chat_read_outlined,
              label: 'Mark as read',
              onTap: () => Navigator.pop(ctx, 'read'),
            ),
          _SheetAction(
            icon: Icons.chat_outlined,
            label: 'Open conversation',
            onTap: () => Navigator.pop(ctx, 'open'),
          ),
        ],
      ),
    );
    if (!mounted) return;
    switch (action) {
      case 'pin':
        bloc.add(PinThread(t.id, pinned: !t.pinned));
        AppDialogs.showSnackBar(
          context,
          message: t.pinned ? 'Conversation unpinned' : 'Pinned to top',
        );
      case 'read':
        bloc.add(MarkThreadRead(t.id));
        AppDialogs.showSnackBar(context, message: 'Marked as read');
      case 'open':
        _open(t);
    }
  }

  Future<void> _options() async {
    final bloc = context.read<MessagesBloc>();
    final unread = widget.data.unreadThreads;
    final result = await showAppSheet<Object>(
      context,
      useRootNavigator: true,
      title: 'Sort & filter',
      subtitle: 'Choose how conversations are listed.',
      builder: (ctx) => Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text('SORT BY', style: T.capsMuted),
          SizedBox(height: 8.h),
          AppChoiceChips(
            items: const ['Most recent', 'Unread first'],
            value: _sort == _Sort.recent ? 'Most recent' : 'Unread first',
            check: true,
            onChanged: (v) => Navigator.pop(
              ctx,
              v == 'Most recent' ? _Sort.recent : _Sort.unreadFirst,
            ),
          ),
          SizedBox(height: 18.h),
          AppButton(
            unread == 0 ? 'Everything is read' : 'Mark all as read ($unread)',
            icon: Icons.done_all_rounded,
            kind: BtnKind.soft,
            onPressed: unread == 0 ? null : () => Navigator.pop(ctx, 'all'),
          ),
        ],
      ),
    );
    if (!mounted) return;
    if (result is _Sort) setState(() => _sort = result);
    if (result == 'all') {
      bloc.add(const MarkAllThreadsRead());
      AppDialogs.showSnackBar(
        context,
        message: 'All conversations marked as read',
      );
    }
  }

  Future<void> _drafts() async {
    final bloc = context.read<MessagesBloc>();
    final drafts = widget.data.drafts;
    final picked = await showAppSheet<Object>(
      context,
      useRootNavigator: true,
      title: 'Drafts',
      subtitle: drafts.isEmpty
          ? 'No unsent messages.'
          : 'Tap a draft to continue writing.',
      builder: (ctx) => Column(
        children: [
          for (final d in drafts)
            Padding(
              padding: EdgeInsets.only(bottom: 10.h),
              child: AppFileChip(
                key: ValueKey('draft-${d.id}'),
                name: d.title,
                icon: Icons.edit_note_rounded,
                tone: Tone.brand,
                size: d.category.label,
                sub: 'Saved ${relTime(d.updatedAt)}',
                onTap: () => Navigator.pop(ctx, d),
                trailing: IconButton(
                  tooltip: 'Delete draft',
                  onPressed: () => Navigator.pop(ctx, 'delete:${d.id}'),
                  icon: Icon(
                    Icons.delete_outline_rounded,
                    size: 20.r,
                    color: C.slate,
                  ),
                ),
              ),
            ),
        ],
      ),
    );
    if (!mounted) return;
    if (picked is MessageDraft) {
      context.push(RoutePaths.newMessageWith(draft: picked.id));
    } else if (picked is String && picked.startsWith('delete:')) {
      bloc.add(DeleteDraft(picked.substring(7)));
      AppDialogs.showSnackBar(context, message: 'Draft deleted');
    }
  }

  static IconData _filterIcon(MessageFilter f) => switch (f) {
    MessageFilter.all => Icons.forum_outlined,
    MessageFilter.teachers => Icons.school_outlined,
    MessageFilter.administration => Icons.account_balance_outlined,
    MessageFilter.transport => Icons.directions_bus_outlined,
    MessageFilter.unread => Icons.mark_chat_unread_outlined,
  };

  @override
  Widget build(BuildContext context) {
    final threads = _visible;
    final data = widget.data;
    final pinned = threads.where((t) => t.pinned).toList();
    final others = threads.where((t) => !t.pinned).toList();
    final unread = data.unreadThreads;
    return Stack(
      children: [
        ListView(
          key: const Key('messages-list'),
          padding: EdgeInsets.only(bottom: 170.h),
          children: [
            Padding(
              padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 0),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AppSearchField(
                    controller: _search,
                    hint: 'Search teachers, office, notices...',
                    onChanged: (v) => setState(() => _query = v),
                  ),
                  SizedBox(height: 12.h),
                  MessageFilterBar(
                    key: const Key('messages-filters'),
                    items: [for (final f in MessageFilter.values) f.label],
                    icons: [
                      for (final f in MessageFilter.values) _filterIcon(f),
                    ],
                    counts: [
                      for (final f in MessageFilter.values)
                        f == MessageFilter.unread ? unread : null,
                    ],
                    index: MessageFilter.values.indexOf(_filter),
                    onChanged: (i) =>
                        setState(() => _filter = MessageFilter.values[i]),
                  ),
                  SizedBox(height: 4.h),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          unread == 0
                              ? 'All caught up'
                              : '$unread unread conversation${unread == 1 ? '' : 's'}',
                          style: T.small,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      Semantics(
                        button: true,
                        label: 'Sort and filter',
                        child: InkWell(
                          key: const Key('messages-options'),
                          borderRadius: BorderRadius.circular(R.sm),
                          onTap: _options,
                          child: Padding(
                            padding: EdgeInsets.symmetric(
                              horizontal: 6.w,
                              vertical: 10.h,
                            ),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(
                                  Icons.swap_vert_rounded,
                                  size: 18.r,
                                  color: C.slate,
                                ),
                                SizedBox(width: 4.w),
                                Text(
                                  _sort == _Sort.recent
                                      ? 'Recent'
                                      : 'Unread first',
                                  style: T.smallStrong.copyWith(color: C.slate),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            if (threads.isEmpty)
              Padding(
                padding: EdgeInsets.all(S.page),
                child: AppCard(
                  child: AppEmptyState(
                    _query.isNotEmpty
                        ? 'No matches for "$_query"'
                        : (_filter == MessageFilter.unread
                              ? 'All caught up'
                              : 'No conversations yet'),
                    hint: _query.isNotEmpty
                        ? 'Try a teacher name, office or subject.'
                        : 'Start a new chat with a teacher or the school office.',
                    icon: _filter == MessageFilter.unread
                        ? Icons.mark_chat_read_outlined
                        : Icons.chat_bubble_outline_rounded,
                  ),
                ),
              ),
            if (pinned.isNotEmpty) ...[
              const _GroupLabel('Pinned', Icons.push_pin_rounded),
              _threadList(pinned),
            ],
            if (others.isNotEmpty) ...[
              _GroupLabel(
                pinned.isNotEmpty ? 'Recent' : 'Conversations',
                Icons.forum_outlined,
              ),
              _threadList(others),
            ],
            const _GroupLabel('Drafts', Icons.edit_note_rounded),
            Material(
              color: C.bg,
              child: InkWell(
                key: const Key('messages-drafts'),
                onTap: _drafts,
                child: Padding(
                  padding: EdgeInsets.fromLTRB(S.page, 10.h, S.page, 10.h),
                  child: Row(
                    children: [
                      IconTile(Icons.edit_note_rounded, size: 44),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'Drafts (${data.drafts.length})',
                              style: T.bodyStrong,
                            ),
                            Text(
                              data.drafts.isEmpty
                                  ? 'No unsent messages'
                                  : 'Continue writing an unsent message',
                              style: T.small,
                            ),
                          ],
                        ),
                      ),
                      Icon(
                        Icons.chevron_right_rounded,
                        color: C.muted,
                        size: 22.r,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ],
        ),
        Positioned(
          right: S.page,
          bottom: 100.h,
          child: FloatingActionButton.extended(
            key: const Key('messages-new-chat'),
            heroTag: 'messages-new-chat',
            tooltip: 'New chat',
            onPressed: () => context.push(RoutePaths.newMessage),
            backgroundColor: C.primary,
            foregroundColor: Colors.white,
            icon: Icon(Icons.edit_outlined, size: 20.r),
            label: Text('New Chat', style: T.button),
          ),
        ),
      ],
    );
  }

  Widget _threadList(List<MessageThread> list) => Column(
    children: [
      for (var i = 0; i < list.length; i++) ...[
        if (i > 0)
          Divider(
            height: 1,
            color: C.border,
            indent: S.page + 64.w,
            endIndent: S.page,
          ),
        ThreadTile(
          key: ValueKey('thread-${list[i].id}'),
          thread: list[i],
          onTap: () => _open(list[i]),
          onLongPress: () => _threadActions(list[i]),
        ),
      ],
    ],
  );
}

class _GroupLabel extends StatelessWidget {
  const _GroupLabel(this.title, this.icon);
  final String title;
  final IconData icon;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(S.page + 2.w, 16.h, S.page, 6.h),
    child: Row(
      children: [
        Icon(icon, size: 14.r, color: C.slate),
        SizedBox(width: 6.w),
        Text(title.toUpperCase(), style: T.capsMuted),
      ],
    ),
  );
}

/// Horizontal filter pills with an icon and an optional count badge (teacher Chat tab).
class MessageFilterBar extends StatelessWidget {
  const MessageFilterBar({
    super.key,
    required this.items,
    required this.icons,
    required this.counts,
    required this.index,
    required this.onChanged,
  });
  final List<String> items;
  final List<IconData> icons;
  final List<int?> counts;
  final int index;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) => SizedBox(
    height: 38.h,
    // few pills: build them all so each one can be scrolled into view
    child: SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      clipBehavior: Clip.none,
      child: Row(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) SizedBox(width: 8.w),
            _pill(i),
          ],
        ],
      ),
    ),
  );

  Widget _pill(int i) {
    final on = i == index;
    final count = counts[i];
    return Semantics(
      button: true,
      selected: on,
      label: count != null && count > 0 ? '${items[i]}, $count' : items[i],
      excludeSemantics: true,
      child: InkWell(
        borderRadius: BorderRadius.circular(R.pill),
        onTap: () => onChanged(i),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 38.h,
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: on ? C.primary : C.bg,
            borderRadius: BorderRadius.circular(R.pill),
            border: Border.all(color: on ? C.primary : C.border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icons[i], size: 15.r, color: on ? Colors.white : C.slate),
              SizedBox(width: 6.w),
              Text(
                items[i],
                style: T.smallStrong.copyWith(
                  color: on ? Colors.white : C.ink,
                  fontSize: 12.5.sp,
                ),
              ),
              if (count != null && count > 0) ...[
                SizedBox(width: 6.w),
                Container(
                  key: ValueKey('filter-count-$i'),
                  padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
                  decoration: BoxDecoration(
                    color: on
                        ? Colors.white.withValues(alpha: .22)
                        : C.primarySoft,
                    borderRadius: BorderRadius.circular(R.pill),
                  ),
                  child: Text(
                    '$count',
                    style: T.small.copyWith(
                      color: on ? Colors.white : C.primary,
                      fontWeight: FontWeight.w800,
                      fontSize: 10.5.sp,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _SheetAction extends StatelessWidget {
  const _SheetAction({
    required this.icon,
    required this.label,
    required this.onTap,
  });
  final IconData icon;
  final String label;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    minTileHeight: 52.h,
    leading: IconTile(icon, size: 40),
    title: Text(label, style: T.bodyStrong),
    onTap: onTap,
  );
}
