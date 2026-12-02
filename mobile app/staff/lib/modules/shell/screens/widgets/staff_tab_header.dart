import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../auth/bloc/auth_bloc.dart';
import '../../../notifications/bloc/notifications_bloc.dart';
import '../../../profile/bloc/profile_bloc.dart';

/// Top bar of the tab screens, like the parent and teacher apps': the logo (Home) or the tab's icon tile, an eyebrow,
/// the title and a caption, then the bell (with the unread dot) on Home or the avatar (-> Profile) elsewhere.
class StaffTabHeader extends StatelessWidget {
  const StaffTabHeader({super.key, required this.title, this.subtitle, this.eyebrow, this.icon, this.bell = false, this.avatar = true, this.semanticLabel});
  final String title;
  final String? subtitle, eyebrow, semanticLabel;
  final IconData? icon;
  final bool bell, avatar;

  @override
  Widget build(BuildContext context) {
    final user = context.select<AuthBloc, StaffUser?>((b) => b.state.user);
    final profile = context.select<ProfileBloc, StaffProfile?>((b) => b.state.data);
    final unread = context.select<NotificationsBloc, int>((b) => b.state.unread);
    return AppTabHeader(
      title: title,
      eyebrow: eyebrow,
      subtitle: subtitle ?? (profile?.schoolName.isNotEmpty == true ? profile!.schoolName : user?.designation),
      icon: icon,
      userName: profile?.name ?? user?.name ?? '',
      hasUnread: unread > 0,
      showBell: bell,
      showAvatar: avatar && !bell,
      semanticLabel: semanticLabel,
      onBell: () => context.push(RoutePaths.notifications),
      onAvatar: () => context.go(RoutePaths.profile),
    );
  }
}
