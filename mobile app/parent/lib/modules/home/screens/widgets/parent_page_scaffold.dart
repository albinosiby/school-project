import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../family/bloc/family_bloc.dart';
import '../../../notifications/screens/widgets/notification_bell.dart';

/// Scaffold of the pushed parent screens (Track Live, Behaviour, Leave, Live classes, Tests, ...), like the
/// teacher app's detail pages: white header with a back arrow, title and optional caption and actions,
/// the bell (unread dot) and guardian avatar on the right (like the teacher's home-module pages), a light page
/// and an optional sticky bottom bar.
class ParentPageScaffold extends StatelessWidget {
  const ParentPageScaffold({
    super.key,
    required this.title,
    required this.body,
    this.subtitle,
    this.actions = const [],
    this.bottom,
    this.fallbackRoute = RoutePaths.home,
    this.headerActions = true,
  });
  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final Widget body;
  final Widget? bottom;
  final String fallbackRoute;

  /// Bell (-> notifications) and avatar (-> profile) after [actions].
  final bool headerActions;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: C.surface,
    appBar: DetailHeader(
      title,
      subtitle: subtitle,
      fallbackRoute: fallbackRoute,
      actions: [
        ...actions,
        if (headerActions)
          UnreadNotificationsBuilder(
            builder: (context, unread) => AppHeaderActions(
              userName: context.select<FamilyBloc, String>((b) => b.state.guardian?.name ?? 'Parent'),
              hasUnread: unread > 0,
              onAvatar: () => context.push(RoutePaths.profile),
            ),
          ),
      ],
    ),
    body: body,
    bottomNavigationBar: bottom == null
        ? null
        : SafeArea(
            child: Container(
              padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
              decoration: const BoxDecoration(
                color: C.bg,
                border: Border(top: BorderSide(color: C.border)),
              ),
              child: bottom,
            ),
          ),
  );
}
