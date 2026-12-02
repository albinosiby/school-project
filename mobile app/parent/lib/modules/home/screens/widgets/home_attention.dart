import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../../documents/models/document_request_models.dart';
import '../../../fees/models/fee_models.dart';
import '../../../leave/models/leave_models.dart';
import '../../models/home_models.dart';

/// One row of "Needs your attention".
class AttentionItem {
  const AttentionItem({
    required this.id,
    required this.icon,
    required this.tone,
    required this.title,
    required this.sub,
    required this.route,
    this.badge,
  });
  final String id, title, sub, route;
  final IconData icon;
  final Tone tone;

  /// Short status pill on the right ("Overdue", "Live", "Approved").
  final String? badge;
}

const _tabRoutes = {RoutePaths.home, RoutePaths.fees, RoutePaths.messages, RoutePaths.more};

/// Opens a route from Home: tabs (and Academics sections) switch with `go`, everything else is pushed.
void openHomeRoute(BuildContext context, String route) =>
    _tabRoutes.contains(route) || (route.startsWith(RoutePaths.academics) && !route.startsWith('${RoutePaths.academics}/'))
    ? context.go(route)
    : context.push(route);

String _dueWord(DateTime due, DateTime now) {
  final d = dateOnly(due).difference(dateOnly(now)).inDays;
  if (d < 0) return 'Overdue since ${fmtShort(due)}';
  if (d == 0) return 'Due today';
  if (d == 1) return 'Due tomorrow';
  return 'Due ${fmtShort(due)}';
}

/// Everything waiting on the parent for the selected child: live tests, fees due, homework, document
/// requests, notices to acknowledge and leave decisions. Pure, so it is unit-testable.
List<AttentionItem> parentAttentionItems(HomeSummary s, DateTime now) {
  final items = <AttentionItem>[];
  for (final t in s.liveTests ?? const []) {
    final left = t.remainingAt(now).inMinutes;
    items.add(AttentionItem(
      id: 'test_${t.id}',
      icon: Icons.quiz_outlined,
      tone: Tone.purple,
      title: 'Online test is live: ${t.title}',
      sub: [if (t.subject.isNotEmpty) t.subject, if (left > 0) '$left min left'].join(' • '),
      route: RoutePaths.test(t.id),
      badge: 'Live',
    ));
  }
  final fees = s.feesDue ?? const <Invoice>[];
  if (fees.isNotEmpty) {
    final total = fees.fold<double>(0, (a, i) => a + i.balance);
    final overdue = fees.any((i) => i.statusAt(now) == InvoiceStatus.overdue);
    items.add(AttentionItem(
      id: 'fees',
      icon: Icons.account_balance_wallet_outlined,
      tone: overdue ? Tone.danger : Tone.warning,
      title: 'Fees due • ${inr(total)}',
      sub: '${fees.length} ${fees.length == 1 ? 'invoice' : 'invoices'} • ${_dueWord(fees.first.due, now)}',
      route: RoutePaths.fees,
      badge: overdue ? 'Overdue' : '${fees.length} due',
    ));
  }
  for (final h in s.homeworkDue.take(3)) {
    final late = dateOnly(h.due).isBefore(dateOnly(now));
    items.add(AttentionItem(
      id: 'hw_${h.id}',
      icon: Icons.assignment_outlined,
      tone: late ? Tone.danger : Tone.brand,
      title: '${h.subject.isEmpty ? 'Homework' : h.subject}: ${h.title}',
      sub: '${_dueWord(h.due, now)} • Not handed in',
      route: RoutePaths.homework(h.id),
    ));
  }
  if (s.homeworkDue.length > 3) {
    items.add(AttentionItem(
      id: 'hw_more',
      icon: Icons.assignment_outlined,
      tone: Tone.brand,
      title: '${s.homeworkDue.length - 3} more assignments pending',
      sub: 'See all homework',
      route: RoutePaths.academicsSection('homework'),
    ));
  }
  for (final d in s.docRequests ?? const <DocRequest>[]) {
    final again = d.status == DocRequestStatus.reupload;
    items.add(AttentionItem(
      id: 'doc_${d.id}',
      icon: Icons.upload_file_outlined,
      tone: again || d.urgent ? Tone.danger : Tone.warning,
      title: again ? 'Re-upload: ${d.doc}' : 'Upload: ${d.doc}',
      sub: [
        if (d.teacher.isNotEmpty) 'Requested by ${d.teacher}',
        if (d.due != null) _dueWord(d.due!, now),
      ].join(' • '),
      route: RoutePaths.documents,
      badge: d.urgent ? 'Urgent' : null,
    ));
  }
  for (final n in s.noticesToAck.take(3)) {
    items.add(AttentionItem(
      id: 'ack_${n.id}',
      icon: Icons.campaign_outlined,
      tone: Tone.brand,
      title: n.title,
      sub: '${n.from.isEmpty ? 'School office' : n.from} • ${fmtShort(n.date)} • Please acknowledge',
      route: RoutePaths.circular(n.id),
      badge: 'Acknowledge',
    ));
  }
  for (final l in s.leaveDecisions ?? const <LeaveRequest>[]) {
    final ok = l.status == LeaveStatus.approved;
    final range = sameDay(l.from, l.to) ? fmtShort(l.from) : '${fmtShort(l.from)} – ${fmtShort(l.to)}';
    items.add(AttentionItem(
      id: 'leave_${l.id}',
      icon: ok ? Icons.event_available_outlined : Icons.event_busy_outlined,
      tone: ok ? Tone.success : Tone.danger,
      title: 'Leave ${ok ? 'approved' : 'declined'} • $range',
      sub: (l.reviewerNote ?? '').isNotEmpty ? l.reviewerNote! : l.reason,
      route: RoutePaths.leave,
      badge: ok ? 'Approved' : 'Declined',
    ));
  }
  return items;
}

/// "Needs your attention" card: one hairline-separated row per item, or "All caught up".
class HomeAttentionCard extends StatelessWidget {
  const HomeAttentionCard({super.key, required this.summary, required this.now});
  final HomeSummary summary;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final items = parentAttentionItems(summary, now);
    if (items.isEmpty) {
      final ready = summary.attentionReady;
      return AppCard(
        radius: R.lg,
        child: Row(
          children: [
            IconTile(ready ? Icons.check_circle_outline_rounded : Icons.hourglass_empty_rounded, tone: ready ? Tone.success : Tone.neutral),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(ready ? 'All caught up' : 'Checking…', style: T.h3),
                  Text(ready ? 'Nothing is waiting for you right now.' : 'Looking for fees, tests and requests.', style: T.small),
                ],
              ),
            ),
          ],
        ),
      );
    }
    return AppCard(
      radius: R.lg,
      padding: EdgeInsets.zero,
      child: Column(
        children: [
          for (var i = 0; i < items.length; i++) ...[
            if (i > 0) Divider(height: 1, color: C.border),
            _AttentionRow(items[i]),
          ],
        ],
      ),
    );
  }
}

class _AttentionRow extends StatelessWidget {
  const _AttentionRow(this.item);
  final AttentionItem item;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: [item.title, item.sub, ?item.badge].join(', '),
    excludeSemantics: true,
    child: InkWell(
      key: ValueKey('attention-${item.id}'),
      onTap: () => openHomeRoute(context, item.route),
      child: Padding(
        padding: EdgeInsets.fromLTRB(14.w, 12.h, 8.w, 12.h),
        child: Row(
          children: [
            IconTile(item.icon, tone: item.tone, size: 36),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(item.title, style: T.h3.copyWith(fontSize: 14.sp), maxLines: 2, overflow: TextOverflow.ellipsis),
                  if (item.sub.isNotEmpty) ...[
                    SizedBox(height: 2.h),
                    Text(item.sub, style: T.small, maxLines: 2, overflow: TextOverflow.ellipsis),
                  ],
                ],
              ),
            ),
            if (item.badge != null) ...[
              SizedBox(width: 6.w),
              ConstrainedBox(constraints: BoxConstraints(maxWidth: 96.w), child: Pill(item.badge!, tone: item.tone)),
            ],
            Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
          ],
        ),
      ),
    ),
  );
}
