import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../models/notice_models.dart';

/// One notice row: category icon, title, author and time, urgent / pinned pills; opens the detail page.
class NoticeTile extends StatelessWidget {
  const NoticeTile({super.key, required this.notice});
  final Notice notice;

  @override
  Widget build(BuildContext context) {
    final n = notice;
    return AppEntryCard(
      margin: EdgeInsets.only(bottom: 10.h),
      icon: n.urgent ? Icons.priority_high_rounded : Icons.campaign_rounded,
      tone: n.urgent ? Tone.danger : Tone.brand,
      title: n.title,
      meta: [if (n.author.isNotEmpty) n.author, if (n.sentAt != null) relTime(n.sentAt!)].join(' · '),
      body: n.body.length > 140 ? '${n.body.substring(0, 140)}…' : n.body,
      badge: n.urgent ? const Pill('Urgent', tone: Tone.danger) : n.pinned ? const Pill('Pinned', tone: Tone.brand, icon: Icons.push_pin_rounded) : null,
      onTap: () => context.push(RoutePaths.notice(n.id)),
    );
  }
}
