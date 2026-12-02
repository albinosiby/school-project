import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../../config/routes/routes.dart';
import '../../../../core/widgets/data_view.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../../utils/helpers/clock.dart';
import '../../../auth/bloc/auth_bloc.dart';
import '../../../notices/bloc/notices_bloc.dart';
import '../../../notices/screens/widgets/notice_tile.dart';
import '../../../profile/bloc/profile_bloc.dart';

/// "Good morning, Meera", today's date and the designation (the parent and teacher apps' greeting).
class HomeGreeting extends StatelessWidget {
  const HomeGreeting({super.key});

  @override
  Widget build(BuildContext context) {
    final now = Clock.now();
    final user = context.select<AuthBloc, StaffUser?>((b) => b.state.user);
    final profile = context.select<ProfileBloc, StaffProfile?>((b) => b.state.data);
    final name = (profile?.name ?? user?.name ?? '').trim();
    final first = name.isEmpty ? 'there' : name.split(RegExp(r'\s+')).first;
    final hello = now.hour < 12 ? 'Good morning' : (now.hour < 17 ? 'Good afternoon' : 'Good evening');
    return Semantics(
      header: true,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 4.h, horizontal: 2.w),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('$hello, $first', style: T.h1, maxLines: 1, overflow: TextOverflow.ellipsis),
          SizedBox(height: 2.h),
          Text(DateFormat('EEEE, d MMMM yyyy').format(now), style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
          Text(
            [profile?.designation ?? user?.designation ?? '', if ((profile?.schoolName ?? '').isNotEmpty) profile!.schoolName].where((e) => e.isNotEmpty).join(' • '),
            style: T.small.copyWith(color: C.primary),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ]),
      ),
    );
  }
}

/// The latest three notices with a link to all of them.
class LatestNotices extends StatelessWidget {
  const LatestNotices({super.key});

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    SectionHeader('Latest notices', icon: Icons.campaign_outlined, action: 'All', onAction: () => context.push(RoutePaths.notices)),
    SizedBox(height: 8.h),
    DataView<NoticesBloc, List<Notice>>(
      create: () => getIt<NoticesBloc>(),
      nested: true,
      builder: (context, notices) => notices.isEmpty
          ? AppSurfaceCard(child: Text('No notices for staff right now.', style: T.body))
          : Column(children: [for (final n in notices.take(3)) NoticeTile(notice: n)]),
    ),
  ]);
}

/// A compact status card: icon tile, title, one or two lines and an optional action.
class StatusCard extends StatelessWidget {
  const StatusCard({super.key, required this.icon, required this.title, required this.body, this.tone = Tone.brand, this.badge, this.onTap});
  final IconData icon;
  final String title, body;
  final Tone tone;
  final Widget? badge;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) => AppSurfaceCard(
    onTap: onTap,
    semanticLabel: '$title. $body',
    child: Row(children: [
      IconTile(icon, tone: tone),
      SizedBox(width: 12.w),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
          Text(body, style: T.small, maxLines: 3, overflow: TextOverflow.ellipsis),
        ]),
      ),
      if (badge != null) ...[SizedBox(width: 8.w), badge!],
      if (onTap != null) Icon(Icons.chevron_right_rounded, color: C.slate, size: 22.r),
    ]),
  );
}
