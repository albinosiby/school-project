import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../utils/helpers/date_helper.dart';
import '../bloc/notices_bloc.dart';
import '../models/notice_models.dart';
import 'widgets/circular_widgets.dart';

/// What the circulars list shows.
enum CircularView { all, unread, toAcknowledge }

extension CircularViewX on CircularView {
  String get label => switch (this) {
    CircularView.all => 'All',
    CircularView.unread => 'Unread',
    CircularView.toAcknowledge => 'To acknowledge',
  };

  bool matches(Notice c) => switch (this) {
    CircularView.all => true,
    CircularView.unread => !c.read,
    CircularView.toAcknowledge => c.needsAction,
  };
}

/// Circulars matching [view], the search [query] (title, message, sender, ref) and the [group] (null = all).
List<Notice> filterCirculars(List<Notice> all, {CircularView view = CircularView.all, String query = '', String? group}) {
  final q = query.trim().toLowerCase();
  return [
    for (final c in all)
      if (view.matches(c) &&
          (group == null || c.group == group) &&
          (q.isEmpty ||
              c.title.toLowerCase().contains(q) ||
              c.body.toLowerCase().contains(q) ||
              c.from.toLowerCase().contains(q) ||
              c.ref.toLowerCase().contains(q)))
        c,
  ];
}

/// Pinned, This week (the last 7 days) and Earlier, newest first in each.
({List<Notice> pinned, List<Notice> thisWeek, List<Notice> earlier}) groupCirculars(List<Notice> list, {DateTime? now}) {
  final weekAgo = plusDays(-6, from: dateOnly(now ?? DateTime.now()));
  final sorted = [...list]..sort((a, b) => b.date.compareTo(a.date));
  return (
    pinned: [for (final c in sorted) if (c.pinned) c],
    thisWeek: [for (final c in sorted) if (!c.pinned && !dateOnly(c.date).isBefore(weekAgo)) c],
    earlier: [for (final c in sorted) if (!c.pinned && dateOnly(c.date).isBefore(weekAgo)) c],
  );
}

/// School circulars, like the teacher app's: search, All / Unread / To acknowledge (then the groups that have
/// circulars), grouped Pinned / This week / Earlier.
class CircularsScreen extends StatefulWidget {
  const CircularsScreen({super.key});
  @override
  State<CircularsScreen> createState() => _CircularsScreenState();
}

class _CircularsScreenState extends State<CircularsScreen> {
  CircularView _view = CircularView.all;
  String _query = '';
  String? _group;

  @override
  Widget build(BuildContext context) => NoticesScope(
    builder: (context, s) {
      final items = s.data ?? const <Notice>[];
      final unread = items.where((c) => !c.read).length;
      final toAck = items.where((c) => c.needsAction).length;
      return DetailScaffold(
        title: 'Circulars',
        subtitle: s.data == null
            ? null
            : unread > 0
            ? '$unread unread • $toAck to acknowledge'
            : (toAck > 0 ? '$toAck to acknowledge' : 'All caught up'),
        fallbackRoute: RoutePaths.home,
        body: s.hasError
            ? AppErrorWidget(
                message: s.error ?? 'Could not load circulars.',
                onRetry: () => context.read<NoticesBloc>().add(const RefreshChildData()),
              )
            : s.data == null
            ? const AppLoading(rows: 4)
            : _list(context, items, unread, toAck),
      );
    },
  );

  Widget _list(BuildContext context, List<Notice> items, int unread, int toAck) {
    final groups = [
      for (final g in const ['Academic', 'Events', 'Admin', 'General'])
        if (items.any((c) => c.group == g)) g,
    ];
    final list = filterCirculars(items, view: _view, query: _query, group: _group);
    final g = groupCirculars(list);
    List<Widget> section(String title, List<Notice> rows) => [
      if (rows.isNotEmpty) ...[
        Padding(
          padding: EdgeInsets.fromLTRB(2.w, 12.h, 2.w, 8.h),
          child: Text(title.toUpperCase(), style: T.capsMuted.copyWith(fontSize: 11.sp, letterSpacing: .6)),
        ),
        for (final c in rows) CircularTile(c),
      ],
    ];
    return RefreshIndicator(
      onRefresh: () async {
        context.read<NoticesBloc>().add(const RefreshChildData());
        await Future<void>.delayed(const Duration(milliseconds: 400));
      },
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 32.h),
        children: [
          AppSearchField(
            key: const ValueKey('circular-search'),
            hint: 'Search circulars, ref no…',
            onChanged: (v) => setState(() => _query = v),
          ),
          SizedBox(height: 10.h),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (final v in CircularView.values)
                  _Chip(
                    key: ValueKey('circular-filter-${v.name}'),
                    label: v.label,
                    count: switch (v) {
                      CircularView.all => null,
                      CircularView.unread => unread,
                      CircularView.toAcknowledge => toAck,
                    },
                    on: _view == v,
                    onTap: () => setState(() => _view = v),
                  ),
                if (groups.length > 1) ...[
                  Container(width: 1, height: 20.h, margin: EdgeInsets.symmetric(horizontal: 6.w), color: C.border),
                  for (final grp in groups)
                    _Chip(
                      label: Notice.labelOf(grp),
                      on: _group == grp,
                      soft: true,
                      onTap: () => setState(() => _group = _group == grp ? null : grp),
                    ),
                ],
              ],
            ),
          ),
          SizedBox(height: 6.h),
          if (list.isEmpty)
            Padding(
              padding: EdgeInsets.only(top: 24.h),
              child: AppEmptyState(
                _view != CircularView.all
                    ? 'You are all caught up'
                    : (items.isEmpty ? 'No circulars yet' : 'No circulars found'),
                hint: _view != CircularView.all
                    ? 'Nothing ${_view == CircularView.unread ? 'unread' : 'to acknowledge'} here.'
                    : (items.isEmpty
                          ? 'Circulars from the school office appear here.'
                          : 'Try a different search or category.'),
                icon: Icons.campaign_outlined,
              ),
            ),
          ...section('Pinned', g.pinned),
          ...section('This week', g.thisWeek),
          ...section('Earlier', g.earlier),
        ],
      ),
    );
  }
}

/// Small filter pill: label (and a count), filled when selected.
class _Chip extends StatelessWidget {
  const _Chip({super.key, required this.label, required this.on, required this.onTap, this.count, this.soft = false});
  final String label;
  final bool on;
  final int? count;
  final VoidCallback onTap;

  /// group chips: a light fill when selected, so only the view chip reads as the main choice
  final bool soft;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(right: 6.w),
    child: Semantics(
      button: true,
      selected: on,
      child: InkWell(
        borderRadius: BorderRadius.circular(R.pill),
        onTap: onTap,
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 150),
          height: 36.h,
          padding: EdgeInsets.symmetric(horizontal: 12.w),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: on ? (soft ? C.primarySoft : C.primary) : C.bg,
            borderRadius: BorderRadius.circular(R.pill),
            border: Border.all(color: on ? (soft ? C.primary.withValues(alpha: .4) : C.primary) : C.border),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                label,
                style: T.smallStrong.copyWith(fontSize: 12.5.sp, color: on && !soft ? Colors.white : C.ink),
              ),
              if (count != null && count! > 0) ...[
                SizedBox(width: 6.w),
                Container(
                  padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 1.h),
                  decoration: BoxDecoration(
                    color: on && !soft ? Colors.white24 : C.primarySoft,
                    borderRadius: BorderRadius.circular(R.pill),
                  ),
                  child: Text(
                    '$count',
                    style: T.small.copyWith(
                      fontSize: 11.sp,
                      fontWeight: FontWeight.w700,
                      color: on && !soft ? Colors.white : C.primary,
                    ),
                  ),
                ),
              ],
            ],
          ),
        ),
      ),
    ),
  );
}
