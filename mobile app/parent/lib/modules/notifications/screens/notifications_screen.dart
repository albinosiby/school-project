import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/bloc/child_data_bloc.dart' show LoadStatus;
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../bloc/notifications_bloc.dart';
import '../models/notification_models.dart';
import '../models/notification_targets.dart';
import 'widgets/notification_bell.dart';
import 'widgets/notification_visuals.dart';

/// Notification centre, laid out like the teacher app's: "N new" header with a ⋮ menu (mark all read, clear read),
/// filter chips with counts, New / Today / Yesterday / Earlier groups in one card each. Tapping a row marks it read
/// and opens what it is about (the circular, homework, fees…, else its detail page). Swipe left to delete,
/// long-press for options.
class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider.value(
    value: findNotificationsBloc(context) ?? getIt<NotificationsBloc>(),
    child: BlocBuilder<NotificationsBloc, NotificationsState>(
      builder: (context, state) {
        final loading = state.status == LoadStatus.loading && state.items.isEmpty;
        return DetailScaffold(
          title: 'Notifications',
          subtitle: loading ? null : (state.unread > 0 ? '${state.unread} new' : 'All caught up'),
          fallbackRoute: RoutePaths.home,
          actions: [
            IconButton(
              key: const ValueKey('notification-options'),
              tooltip: 'Notification options',
              onPressed: () => _options(context, state),
              icon: Icon(Icons.more_vert_rounded, color: C.slate, size: 24.r),
            ),
          ],
          body: loading
              ? const AppLoading(rows: 5)
              : state.status == LoadStatus.error
              ? AppErrorWidget(
                  message: state.error ?? 'Could not load notifications.',
                  onRetry: () => context.read<NotificationsBloc>().add(const LoadNotifications()),
                )
              : _NotificationList(state: state),
        );
      },
    ),
  );

  void _options(BuildContext context, NotificationsState state) {
    final bloc = context.read<NotificationsBloc>();
    final read = state.items.where((n) => n.read).length;
    showAppSheet<void>(
      context,
      title: 'Notification options',
      builder: (ctx) => Column(
        children: [
          _SheetAction(
            key: const ValueKey('mark-all-read'),
            icon: Icons.done_all_rounded,
            label: 'Mark all as read',
            enabled: state.unread > 0,
            onTap: () {
              Navigator.pop(ctx);
              bloc.add(const MarkAllNotificationsRead());
              AppDialogs.showSnackBar(context, message: 'All notifications marked as read');
            },
          ),
          _SheetAction(
            key: const ValueKey('clear-read'),
            icon: Icons.delete_sweep_outlined,
            label: 'Clear read notifications',
            enabled: read > 0,
            onTap: () {
              Navigator.pop(ctx);
              bloc.add(const ClearReadNotifications());
              AppDialogs.showSnackBar(
                context,
                message: '$read read ${read == 1 ? 'notification' : 'notifications'} cleared',
              );
            },
          ),
          _SheetAction(
            icon: Icons.campaign_outlined,
            label: 'School circulars',
            onTap: () {
              Navigator.pop(ctx);
              context.push(RoutePaths.circulars);
            },
          ),
          _SheetAction(
            icon: Icons.tune_rounded,
            label: 'Notification settings',
            onTap: () {
              Navigator.pop(ctx);
              context.push(RoutePaths.settings);
            },
          ),
        ],
      ),
    );
  }
}

class _SheetAction extends StatelessWidget {
  const _SheetAction({super.key, required this.icon, required this.label, required this.onTap, this.enabled = true});
  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool enabled;

  @override
  Widget build(BuildContext context) => ListTile(
    contentPadding: EdgeInsets.zero,
    minTileHeight: 52.h,
    enabled: enabled,
    leading: Icon(icon, size: 24.r, color: enabled ? C.ink : C.muted),
    title: Text(label, style: T.bodyStrong.copyWith(color: enabled ? C.ink : C.muted)),
    onTap: onTap,
  );
}

class _NotificationList extends StatelessWidget {
  const _NotificationList({required this.state});
  final NotificationsState state;

  @override
  Widget build(BuildContext context) {
    final bloc = context.read<NotificationsBloc>();
    final now = DateTime.now();
    final shown = state.visible;
    // unread first as "New" (except on the New chip itself), then by day
    final groups = <String, List<AppNotification>>{};
    for (final n in shown) {
      final g = !n.read && state.filter != NotificationFilter.unread ? 'New' : notificationGroup(n.time, now: now);
      (groups[g] ??= []).add(n);
    }
    final ordered = [
      for (final g in const ['New', 'Today', 'Yesterday', 'Earlier this week', 'Older'])
        if (groups[g] != null) MapEntry(g, groups[g]!),
    ];
    return Column(
      children: [
        _FilterBar(state: state),
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async => bloc.add(const LoadNotifications()),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.fromLTRB(S.page, 4.h, S.page, 32.h),
              children: [
                if (ordered.isEmpty)
                  Padding(
                    padding: EdgeInsets.only(top: 48.h),
                    child: AppEmptyState(
                      state.filter == NotificationFilter.unread ? 'You are all caught up' : 'No notifications',
                      hint: state.filter == NotificationFilter.all
                          ? 'Homework, attendance, fees, circulars and messages from school show up here.'
                          : 'Nothing in ${state.filter.label} right now.',
                      icon: Icons.notifications_off_outlined,
                    ),
                  )
                else ...[
                  for (final e in ordered) ...[
                    Padding(
                      padding: EdgeInsets.fromLTRB(4.w, 14.h, 4.w, 8.h),
                      child: Text(
                        e.key.toUpperCase(),
                        style: T.capsMuted.copyWith(fontSize: 11.sp, letterSpacing: .6),
                      ),
                    ),
                    Container(
                      decoration: BoxDecoration(
                        color: C.bg,
                        borderRadius: BorderRadius.circular(R.lg),
                        border: Border.all(color: C.border),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: Column(
                        children: [
                          for (var i = 0; i < e.value.length; i++) ...[
                            if (i > 0) Divider(height: 1, indent: 64.w, color: C.border),
                            NotificationTile(e.value[i], now: now),
                          ],
                        ],
                      ),
                    ),
                  ],
                  Padding(
                    padding: EdgeInsets.all(20.r),
                    child: Center(
                      child: Text(
                        'Swipe left to delete • long-press for options',
                        style: T.small.copyWith(color: C.muted),
                        textAlign: TextAlign.center,
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
        ),
      ],
    );
  }
}

/// All, New (when there is something unread), then the categories that have notifications, each with a count.
class _FilterBar extends StatelessWidget {
  const _FilterBar({required this.state});
  final NotificationsState state;

  @override
  Widget build(BuildContext context) => SingleChildScrollView(
    scrollDirection: Axis.horizontal,
    padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 4.h),
    child: Row(
      children: [
        for (final f in NotificationFilter.values)
          if (f == NotificationFilter.all || state.filter == f || state.countFor(f) > 0)
            _FilterChip(
              filter: f,
              selected: state.filter == f,
              count: f == NotificationFilter.all ? state.items.length : state.countFor(f),
            ),
      ],
    ),
  );
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({required this.filter, required this.selected, required this.count});
  final NotificationFilter filter;
  final bool selected;
  final int count;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(right: 6.w),
    child: Semantics(
      button: true,
      selected: selected,
      label: '${filter.label}, $count',
      excludeSemantics: true,
      child: InkWell(
        key: ValueKey('notification-filter-${filter.name}'),
        borderRadius: BorderRadius.circular(R.pill),
        onTap: () => context.read<NotificationsBloc>().add(ChangeNotificationFilter(filter)),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 36.h,
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? C.primary : C.bg,
            borderRadius: BorderRadius.circular(R.pill),
            border: Border.all(color: selected ? C.primary : C.border),
          ),
          child: Text(
            '${filter.label}  $count',
            style: T.smallStrong.copyWith(fontSize: 12.5.sp, color: selected ? Colors.white : C.ink),
          ),
        ),
      ),
    ),
  );
}

/// One notification row: type icon, title, two lines of text, the coloured type label and the time.
/// Tap opens it (marked read); swipe left deletes; long-press shows the options.
class NotificationTile extends StatelessWidget {
  const NotificationTile(this.n, {super.key, this.now});
  final AppNotification n;
  final DateTime? now;

  void _open(BuildContext context) {
    context.read<NotificationsBloc>().add(MarkNotificationRead(n.id));
    openNotificationRoute(context, notificationTarget(n));
  }

  void _delete(BuildContext context) {
    context.read<NotificationsBloc>().add(DeleteNotification(n.id));
    AppDialogs.showSnackBar(context, message: 'Notification deleted');
  }

  void _options(BuildContext context) => showAppSheet<void>(
    context,
    title: n.title,
    builder: (ctx) => Column(
      children: [
        if (!n.read)
          _SheetAction(
            icon: Icons.mark_email_read_outlined,
            label: 'Mark as read',
            onTap: () {
              Navigator.pop(ctx);
              context.read<NotificationsBloc>().add(MarkNotificationRead(n.id));
            },
          ),
        _SheetAction(
          icon: Icons.info_outline_rounded,
          label: 'View details',
          onTap: () {
            Navigator.pop(ctx);
            context.push(RoutePaths.notification(n.id));
          },
        ),
        _SheetAction(
          icon: Icons.delete_outline_rounded,
          label: 'Delete notification',
          onTap: () {
            Navigator.pop(ctx);
            _delete(context);
          },
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final v = visualOf(n);
    final tc = toneColors(v.tone);
    final fresh = !n.read;
    final chat = n.type == 'message' || n.type == 'chat';
    return Dismissible(
      key: ValueKey('notification-${n.id}'),
      direction: DismissDirection.endToStart,
      background: Container(
        padding: EdgeInsets.only(right: 24.w),
        alignment: Alignment.centerRight,
        color: C.dangerSoft,
        child: Icon(Icons.delete_outline_rounded, color: C.danger, size: 22.r),
      ),
      onDismissed: (_) => _delete(context),
      child: Material(
        color: fresh ? C.primarySoft.withValues(alpha: .6) : C.bg,
        child: InkWell(
          onTap: () => _open(context),
          onLongPress: () => _options(context),
          child: Padding(
            padding: EdgeInsets.all(12.r),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                chat
                    ? Avatar(n.title, size: 40)
                    : Container(
                        width: 40.r,
                        height: 40.r,
                        decoration: BoxDecoration(color: tc.bg, shape: BoxShape.circle),
                        child: Icon(v.icon, size: 20.r, color: tc.fg),
                      ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              n.title,
                              style: T.bodyStrong.copyWith(
                                fontSize: 14.sp,
                                fontWeight: fresh ? FontWeight.w800 : FontWeight.w600,
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          SizedBox(width: 8.w),
                          Text(notificationAgo(n.time, now: now), style: T.small.copyWith(fontSize: 11.sp)),
                        ],
                      ),
                      if ((n.summary ?? n.body).trim().isNotEmpty) ...[
                        SizedBox(height: 2.h),
                        Text(
                          (n.summary ?? n.body).replaceAll(RegExp(r'\s+'), ' ').trim(),
                          style: T.small.copyWith(fontSize: 12.5.sp, height: 1.35, color: C.ink.withValues(alpha: .7)),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                      SizedBox(height: 6.h),
                      Row(
                        children: [
                          Flexible(
                            child: Text(
                              n.tag,
                              style: T.small.copyWith(fontSize: 11.sp, color: tc.fg, fontWeight: FontWeight.w700),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (n.childLabel != null) ...[
                            Text('  ·  ', style: T.small.copyWith(fontSize: 11.sp)),
                            Flexible(
                              child: Text(
                                n.childLabel!,
                                style: T.small.copyWith(fontSize: 11.sp),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                          ],
                          if (n.needsAction) ...[
                            const Spacer(),
                            Text(
                              'To acknowledge',
                              style: T.small.copyWith(fontSize: 11.sp, color: C.warningDark, fontWeight: FontWeight.w700),
                            ),
                          ] else if (n.requiresAck && n.acknowledged) ...[
                            const Spacer(),
                            Icon(Icons.verified_rounded, size: 15.r, color: C.successDark),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
