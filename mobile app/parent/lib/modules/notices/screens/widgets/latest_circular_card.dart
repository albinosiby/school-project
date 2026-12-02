import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../models/notice_models.dart';
import 'circular_widgets.dart';

/// The newest circular for Home, like the teacher home's "Latest Circular": a section header with "View all" and the
/// circular's tile (one more line of the message). Prefers a circular still waiting for an acknowledgement or unread,
/// else the newest one. Builds nothing until the circulars are loaded, or when there are none.
/// Reads its own [NoticesBloc] (GetIt) for the selected child.
class LatestCircularCard extends StatelessWidget {
  const LatestCircularCard({super.key, this.showHeader = true});

  /// The "Latest Circular / View all" header above the tile.
  final bool showHeader;

  /// The circular Home shows: the newest unread or to-acknowledge one, else the newest (pinned ones first).
  static Notice? pick(List<Notice> all) {
    if (all.isEmpty) return null;
    final sorted = [...all]
      ..sort((a, b) {
        if (a.pinned != b.pinned) return a.pinned ? -1 : 1;
        return b.date.compareTo(a.date);
      });
    return sorted.where((c) => !c.read || c.needsAction).firstOrNull ?? sorted.first;
  }

  @override
  Widget build(BuildContext context) => NoticesScope(
    builder: (context, s) {
      final c = pick(s.data ?? const []);
      if (c == null) return const SizedBox.shrink();
      return Column(
        key: const ValueKey('latest-circular'),
        crossAxisAlignment: CrossAxisAlignment.stretch,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (showHeader)
            SectionHeader(
              'Latest Circular',
              icon: Icons.campaign_outlined,
              action: 'View all',
              onAction: () => context.push(RoutePaths.circulars),
            ),
          CircularTile(c, highlight: true),
        ],
      );
    },
  );
}
