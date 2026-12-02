import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/bloc/child_data_bloc.dart' show LoadStatus;
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/link_launcher.dart';
import '../bloc/notifications_bloc.dart';
import '../models/notification_models.dart';
import '../models/notification_targets.dart';
import 'widgets/notification_bell.dart';
import 'widgets/notification_visuals.dart';

/// One notification, like the teacher app's: a tinted card with the type icon, label, date and title, the message,
/// links found in it, and a button to what it is about. Opening it marks it read.
class NotificationDetailScreen extends StatefulWidget {
  const NotificationDetailScreen({super.key, required this.id});
  final String id;

  @override
  State<NotificationDetailScreen> createState() => _NotificationDetailScreenState();
}

class _NotificationDetailScreenState extends State<NotificationDetailScreen> {
  late final NotificationsBloc _bloc = findNotificationsBloc(context) ?? getIt<NotificationsBloc>();
  bool _markedRead = false, _deleting = false;
  String get id => widget.id;

  void _markRead(NotificationsState s) {
    final n = s.byId(id);
    if (n == null || n.read || _markedRead) return;
    _markedRead = true; // once; the bloc may still hold the old state
    _bloc.add(MarkNotificationRead(id));
  }

  @override
  void initState() {
    super.initState();
    _markRead(_bloc.state);
  }

  @override
  Widget build(BuildContext context) => BlocProvider.value(
    value: _bloc,
    child: BlocConsumer<NotificationsBloc, NotificationsState>(
      listener: (context, s) => _markRead(s),
      builder: (context, state) {
        final n = state.byId(id);
        return DetailScaffold(
          title: 'Notification',
          fallbackRoute: RoutePaths.notifications,
          actions: [
            if (n != null)
              IconButton(
                tooltip: 'Delete notification',
                onPressed: () => _delete(context, n),
                icon: Icon(Icons.delete_outline_rounded, color: C.danger, size: 24.r),
              ),
          ],
          bottom: n == null ? null : _actions(context, n),
          body: n != null
              ? _Body(n: n)
              : state.status == LoadStatus.loading || _deleting
              ? const AppLoading(rows: 3)
              : const Center(
                  child: AppEmptyState(
                    'Notification not found',
                    hint: 'It may have been deleted.',
                    icon: Icons.notifications_off_outlined,
                  ),
                ),
        );
      },
    ),
  );

  Widget? _actions(BuildContext context, AppNotification n) {
    final ack = n.needsAction;
    final target = notificationTarget(n);
    final hasTarget = target != RoutePaths.notification(n.id);
    if (!ack && !hasTarget) return null;
    return Row(
      children: [
        if (ack)
          Expanded(
            child: AppButton(
              'Acknowledge',
              icon: Icons.check_rounded,
              kind: hasTarget ? BtnKind.outline : BtnKind.primary,
              onPressed: () {
                context.read<NotificationsBloc>().add(AcknowledgeNotification(n.id));
                AppDialogs.showSnackBar(context, message: 'Notice acknowledged');
              },
            ),
          ),
        if (ack && hasTarget) SizedBox(width: 10.w),
        if (hasTarget)
          Expanded(
            child: AppButton(
              notificationActionLabel(n),
              icon: Icons.arrow_forward_rounded,
              onPressed: () => openNotificationRoute(context, target),
            ),
          ),
      ],
    );
  }

  Future<void> _delete(BuildContext context, AppNotification n) async {
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Delete notification?',
      message: '"${n.title}" will be removed from your notifications.',
      confirm: 'Delete',
      danger: true,
    );
    if (!ok || !context.mounted) return;
    setState(() => _deleting = true);
    context.read<NotificationsBloc>().add(DeleteNotification(n.id));
    AppDialogs.showSnackBar(context, message: 'Notification deleted');
    context.canPop() ? context.pop() : context.go(RoutePaths.notifications);
  }
}

class _Body extends StatelessWidget {
  const _Body({required this.n});
  final AppNotification n;

  static final _url = RegExp(r'https?://[^\s)]+');

  Future<void> _launch(BuildContext context, String url) async {
    final launcher = getIt.isRegistered<LinkLauncher>() ? getIt<LinkLauncher>() : UrlLauncherLinkLauncher();
    final ok = await launcher.open(url);
    if (!ok && context.mounted) AppDialogs.showSnackBar(context, message: 'Could not open the link', isError: true);
  }

  @override
  Widget build(BuildContext context) {
    final v = visualOf(n);
    final tc = toneColors(v.tone);
    final links = {for (final m in _url.allMatches(n.body)) m.group(0)!}.toList();
    final footer = [
      if (n.reference != null) 'Ref: ${n.reference}',
      if (n.from != null) n.from!,
    ].join(' - ');
    return ListView(
      padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 32.h),
      children: [
        // ---- what it is
        Container(
          padding: EdgeInsets.all(16.r),
          decoration: BoxDecoration(
            color: tc.bg,
            borderRadius: BorderRadius.circular(R.xl),
            border: Border.all(color: tc.fg.withValues(alpha: .15)),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Container(
                    width: 48.r,
                    height: 48.r,
                    decoration: const BoxDecoration(color: C.bg, shape: BoxShape.circle),
                    child: Icon(v.icon, size: 24.r, color: tc.fg),
                  ),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          n.tag.toUpperCase(),
                          style: T.caps.copyWith(color: tc.fg, fontSize: 11.sp),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        SizedBox(height: 2.h),
                        Text(
                          DateFormat('EEE, d MMM • h:mm a').format(n.time),
                          style: T.small.copyWith(color: C.ink.withValues(alpha: .7)),
                        ),
                      ],
                    ),
                  ),
                  Text(notificationAgo(n.time), style: T.small),
                ],
              ),
              SizedBox(height: 14.h),
              Text(n.title, style: T.h2.copyWith(height: 1.3)),
              if (n.childLabel != null) ...[
                SizedBox(height: 8.h),
                Pill(n.childLabel!, tone: Tone.neutral, icon: Icons.person_outline_rounded),
              ],
            ],
          ),
        ),
        SizedBox(height: 14.h),

        // ---- the message
        if (n.body.trim().isNotEmpty)
          AppCard(
            padding: EdgeInsets.all(16.r),
            child: SizedBox(
              width: double.infinity,
              child: SelectableText(
                n.body.trim(),
                style: T.body.copyWith(color: C.ink, fontSize: 14.5.sp, height: 1.6),
              ),
            ),
          ),

        // ---- links in the message (a Meet link, a form…)
        for (final l in links) ...[
          SizedBox(height: 10.h),
          AppCard(
            padding: EdgeInsets.all(12.r),
            onTap: () => _launch(context, l),
            child: Row(
              children: [
                IconTile(l.contains('meet.google.com') ? Icons.videocam_outlined : Icons.link_rounded, size: 38),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(l.contains('meet.google.com') ? 'Join Google Meet' : 'Open link', style: T.bodyStrong),
                      Text(
                        l.replaceFirst(RegExp(r'^https?://'), ''),
                        style: T.small,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                Icon(Icons.open_in_new_rounded, size: 18.r, color: C.primary),
              ],
            ),
          ),
        ],

        if (n.requiresAck && n.acknowledged) ...[
          SizedBox(height: 14.h),
          const Align(
            alignment: Alignment.centerLeft,
            child: Pill('Acknowledged', tone: Tone.success, icon: Icons.check_rounded),
          ),
        ],
        if (n.needsAction) ...[
          SizedBox(height: 14.h),
          Container(
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(color: C.warningSoft, borderRadius: BorderRadius.circular(R.md)),
            child: Row(
              children: [
                Icon(Icons.info_outline_rounded, color: C.warningDark, size: 20.r),
                SizedBox(width: 8.w),
                Expanded(
                  child: Text(
                    'The school has asked you to acknowledge this notice.',
                    style: T.small.copyWith(color: C.warningDark),
                  ),
                ),
              ],
            ),
          ),
        ],
        if (footer.isNotEmpty) ...[
          SizedBox(height: 24.h),
          Center(
            child: Text(
              footer,
              style: T.small.copyWith(color: C.muted, fontSize: 11.sp),
              textAlign: TextAlign.center,
            ),
          ),
        ],
      ],
    );
  }
}
