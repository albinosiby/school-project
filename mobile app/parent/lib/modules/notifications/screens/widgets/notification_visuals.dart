import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../models/notification_models.dart';

/// Icon and tone of a notification type (the same types as [notificationKind]); [title] refines a few.
({IconData icon, Tone tone}) notificationVisual(String type, {String title = ''}) {
  final t = title.toLowerCase();
  return switch (type) {
    'homework' => (icon: Icons.assignment_turned_in_outlined, tone: Tone.brand),
    'exam' => (icon: Icons.edit_note_rounded, tone: Tone.purple),
    'results' => (icon: Icons.grading_rounded, tone: Tone.purple),
    'test' => (icon: Icons.quiz_outlined, tone: Tone.brand),
    'resource' => (icon: Icons.folder_open_outlined, tone: Tone.success),
    'live' => (icon: Icons.videocam_outlined, tone: Tone.danger),
    'lesson' => (icon: Icons.menu_book_rounded, tone: Tone.brand),
    'assignment' => (icon: Icons.class_outlined, tone: Tone.brand),
    'behaviour' => (
      icon: Icons.workspace_premium_outlined,
      tone: RegExp('concern|incident|warning').hasMatch(t) ? Tone.danger : Tone.warning,
    ),
    'attendance' => (
      icon: Icons.fact_check_outlined,
      tone: t.contains('absen') ? Tone.danger : (t.contains('late') ? Tone.warning : Tone.success),
    ),
    'leave' => (
      icon: Icons.event_busy_outlined,
      tone: t.contains('rejected') ? Tone.danger : (t.contains('approved') ? Tone.success : Tone.warning),
    ),
    'fees' => (
      icon: Icons.account_balance_wallet_outlined,
      tone: t.contains('received') ? Tone.success : (t.contains('not verified') ? Tone.danger : Tone.warning),
    ),
    'message' || 'chat' => (icon: Icons.chat_bubble_outline_rounded, tone: Tone.neutral),
    'meeting' => (icon: Icons.video_call_outlined, tone: Tone.purple),
    'transport' => (icon: Icons.directions_bus_outlined, tone: Tone.brand),
    'notice' || 'circular' => (
      icon: t.startsWith('urgent') ? Icons.priority_high_rounded : Icons.campaign_outlined,
      tone: t.startsWith('urgent') ? Tone.danger : Tone.brand,
    ),
    'ptm' => (icon: Icons.groups_2_outlined, tone: t.contains('cancel') ? Tone.danger : Tone.purple),
    'event' => (icon: Icons.event_outlined, tone: Tone.success),
    'documents' => (icon: Icons.description_outlined, tone: Tone.warning),
    'certificate' => (
      icon: Icons.workspace_premium_outlined,
      tone: t.contains('declined') || t.contains('revoked') ? Tone.danger : Tone.success,
    ),
    _ => (icon: Icons.notifications_none_rounded, tone: Tone.neutral),
  };
}

/// Visual of a notification.
({IconData icon, Tone tone}) visualOf(AppNotification n) => notificationVisual(n.type, title: n.title);

/// "now", "12m ago", "2h ago" today; otherwise the clock time ("4:15 PM"), as in the teacher app.
String notificationAgo(DateTime t, {DateTime? now}) {
  final n = now ?? DateTime.now();
  if (sameDay(t, n)) {
    final d = n.difference(t);
    if (d.inMinutes < 1) return 'now';
    if (d.inMinutes < 60) return '${d.inMinutes}m ago';
    return '${d.inHours}h ago';
  }
  return fmtClock(t);
}

/// "12m ago", "1h ago" today; "Yesterday, 4:30 PM"; "12 Oct, 9:00 AM".
String notificationTimeLabel(DateTime t, {DateTime? now}) {
  final n = now ?? DateTime.now();
  if (sameDay(t, n)) {
    final d = n.difference(t);
    if (d.inMinutes < 1) return 'Just now';
    if (d.inMinutes < 60) return '${d.inMinutes}m ago';
    return '${d.inHours}h ago';
  }
  if (sameDay(t, plusDays(-1, from: n))) return 'Yesterday, ${fmtClock(t)}';
  return DateFormat('d MMM, h:mm a').format(t);
}

/// Day group of the notification list: Today, Yesterday, Earlier this week, Older.
String notificationGroup(DateTime t, {DateTime? now}) {
  final n = now ?? DateTime.now();
  final diff = dateOnly(n).difference(dateOnly(t)).inDays;
  return diff <= 0
      ? 'Today'
      : diff == 1
      ? 'Yesterday'
      : diff < 7
      ? 'Earlier this week'
      : 'Older';
}

/// Opens a notification's deep link: tab roots switch tabs, everything else is pushed.
void openNotificationRoute(BuildContext context, String route) {
  const tabs = {
    RoutePaths.home,
    RoutePaths.academics,
    RoutePaths.fees,
    RoutePaths.messages,
    RoutePaths.more,
  };
  if (tabs.contains(Uri.parse(route).path)) {
    context.go(route);
  } else {
    context.push(route);
  }
}
