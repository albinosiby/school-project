import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../notifications/screens/widgets/notification_bell.dart';
import '../../bloc/family_bloc.dart';
import 'child_switcher.dart';

/// "AY 2026–27": academic years start in April.
String academicYearLabel([DateTime? now]) {
  final n = now ?? DateTime.now();
  final start = n.month >= DateTime.april ? n.year : n.year - 1;
  return 'AY $start–${((start + 1) % 100).toString().padLeft(2, '0')}';
}

/// Icon tile and caption of the tabs when the caller does not pass its own.
const _tabDefaults = <String, (IconData, String)>{
  'Academics': (Icons.school_rounded, 'Attendance, homework and marks'),
  'Fees': (Icons.account_balance_wallet_rounded, 'Invoices, payments and receipts'),
  'Messages': (Icons.chat_bubble_outline_rounded, 'Teachers and the school office'),
  'More': (Icons.grid_view_rounded, 'Tools and services'),
};

/// Top bar of the five tab screens, like the teacher app's: logo (Home) or the tab's icon tile, an optional
/// eyebrow, the title and a caption, then the compact child pill ([ChildSwitcher]) and, on Home, the bell
/// (on More, the guardian avatar). One clean white bar with a hairline; no second row.
class ParentTabHeader extends StatelessWidget {
  const ParentTabHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.eyebrow,
    this.icon,
    this.hasUnread = false,
    this.showChildSwitcher = true,
    this.bell = false,
    this.avatar = false,
    this.semanticLabel,
  });
  final String title;
  final String? subtitle, eyebrow;

  /// Icon of the tile; null uses the tab's default icon, or the app logo when the tab has none (Home).
  final IconData? icon;
  final bool hasUnread, showChildSwitcher;

  /// Home shows the bell, More the guardian avatar (-> profile); the other tabs neither.
  final bool bell, avatar;

  /// Screen-reader label of the title (e.g. "Home" for the brand title).
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final guardian = context.select<FamilyBloc, String>((b) => b.state.guardian?.name ?? 'Parent');
    final defaults = _tabDefaults[title];
    Widget header(int unread) => AppTabHeader(
      title: title,
      eyebrow: eyebrow,
      subtitle: subtitle ?? defaults?.$2,
      icon: icon ?? defaults?.$1,
      userName: guardian,
      hasUnread: hasUnread || unread > 0,
      showBell: bell,
      showAvatar: avatar,
      semanticLabel: semanticLabel,
      trailing: showChildSwitcher ? const ChildSwitcher(compact: true) : null,
      onBell: () => context.push(RoutePaths.notifications),
      onAvatar: () => context.push(RoutePaths.profile),
    );
    return bell ? UnreadNotificationsBuilder(builder: (_, unread) => header(unread)) : header(0);
  }
}
