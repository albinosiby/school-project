import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../config/routes/routes_config.dart' show openAppRoute;
import '../../../core/bloc/data_bloc.dart' show LoadStatus;
import '../../../design_system/design_system.dart';
import '../../../utils/helpers/date_helper.dart';
import '../bloc/notifications_bloc.dart';

IconData _icon(String type) => switch (type) {
  'leave' => Icons.event_note_rounded,
  'attendance' => Icons.fact_check_rounded,
  'notice' => Icons.campaign_rounded,
  'transport' => Icons.directions_bus_rounded,
  'gatepass' => Icons.exit_to_app_rounded,
  _ => Icons.notifications_rounded,
};

/// In-app notifications (`stf_notifications`, newest 50). Tapping one marks it read and opens its screen.
class NotificationsScreen extends StatelessWidget {
  const NotificationsScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocBuilder<NotificationsBloc, NotificationsState>(
    builder: (context, s) => DetailScaffold(
      title: 'Notifications',
      subtitle: s.unread == 0 ? 'All caught up' : '${s.unread} unread',
      fallbackRoute: RoutePaths.home,
      actions: [
        if (s.unread > 0)
          TextButton(
            key: const Key('mark_all_read'),
            onPressed: () => context.read<NotificationsBloc>().add(const MarkAllNotificationsRead()),
            child: Text('Mark all read', style: T.smallStrong.copyWith(color: C.primary)),
          ),
      ],
      body: switch (s.status) {
        LoadStatus.loading => const AppLoading(),
        LoadStatus.error when s.items.isEmpty => AppErrorWidget(
          message: s.error ?? 'Could not load notifications.',
          onRetry: () => context.read<NotificationsBloc>().add(const WatchNotifications()),
        ),
        _ when s.items.isEmpty => const Center(
          child: AppEmptyState('No notifications yet', hint: 'Leave decisions, notices and attendance updates appear here.', icon: Icons.notifications_none_rounded),
        ),
        _ => ListView(
          padding: EdgeInsets.all(16.w),
          children: [
            for (final n in s.items)
              AppSurfaceCard(
                key: Key('notification_${n.id}'),
                margin: EdgeInsets.only(bottom: 10.h),
                padding: EdgeInsets.all(12.w),
                color: n.read ? C.bg : C.primarySoft,
                borderColor: n.read ? null : C.panelBorder,
                semanticLabel: '${n.read ? '' : 'Unread. '}${n.title}',
                onTap: () {
                  context.read<NotificationsBloc>().add(MarkNotificationRead(n.id));
                  if (n.route.isNotEmpty) openAppRoute(context, n.route);
                },
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  IconTile(_icon(n.type), tone: n.read ? Tone.neutral : Tone.brand),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(n.title, style: n.read ? T.bodyStrong.copyWith(fontWeight: FontWeight.w500) : T.bodyStrong),
                      if (n.body.isNotEmpty) Text(n.body, style: T.small),
                      if (n.time != null) Padding(padding: EdgeInsets.only(top: 4.h), child: Text(relTime(n.time!), style: T.small.copyWith(color: C.muted))),
                    ]),
                  ),
                  if (!n.read) Container(width: 9.r, height: 9.r, margin: EdgeInsets.only(top: 6.h), decoration: const BoxDecoration(color: C.danger, shape: BoxShape.circle)),
                ]),
              ),
          ],
        ),
      },
    ),
  );
}
