import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/live_classes_bloc.dart';
import '../models/live_class_models.dart';
import 'widgets/live_class_card.dart';

class LiveClassesScreen extends StatelessWidget {
  const LiveClassesScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Live classes',
    subtitle: 'Online classes on Google Meet',
    fallbackRoute: RoutePaths.more,
    body: Column(
      children: [
        const ChildSwitcher(),
        Expanded(
          child: ChildDataView<LiveClassesBloc, List<LiveClass>>(
            create: () => getIt<LiveClassesBloc>(),
            isEmpty: (d) => d.isEmpty,
            emptyTitle: 'No live classes',
            emptyHint: 'Online classes scheduled by teachers will appear here.',
            emptyIcon: Icons.videocam_off_outlined,
            builder: (context, data, child) {
              final now = DateTime.now();
              final upcoming =
                  data
                      .where((c) => c.statusAt(now) != LiveStatus.ended)
                      .toList()
                    ..sort((a, b) => a.start.compareTo(b.start));
              final ended =
                  data
                      .where((c) => c.statusAt(now) == LiveStatus.ended)
                      .toList()
                    ..sort((a, b) => b.start.compareTo(a.start));
              final today = DateTime(now.year, now.month, now.day);
              final todayCount = upcoming
                  .where(
                    (c) =>
                        !c.start.isBefore(today) &&
                        c.start.isBefore(today.add(const Duration(days: 1))),
                  )
                  .length;
              final weekCount = upcoming
                  .where(
                    (c) => c.start.isBefore(today.add(const Duration(days: 8))),
                  )
                  .length;
              void join(LiveClass c) => joinLiveClass(context, c);
              final rest = upcoming.skip(1).toList();
              return ListView(
                padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 24.h),
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: _Stat(
                          value: todayCount,
                          label: 'Today',
                          icon: Icons.today_rounded,
                          tone: Tone.brand,
                        ),
                      ),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: _Stat(
                          value: weekCount,
                          label: 'Next 7 days',
                          icon: Icons.date_range_rounded,
                          tone: Tone.purple,
                        ),
                      ),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: _Stat(
                          value: ended.length,
                          label: 'Earlier',
                          icon: Icons.history_rounded,
                          tone: Tone.success,
                        ),
                      ),
                    ],
                  ),
                  if (upcoming.isNotEmpty) ...[
                    const _SectionLabel('Upcoming and live'),
                    LiveClassCard(
                      item: upcoming.first,
                      onJoin: () => join(upcoming.first),
                    ),
                    for (var i = 0; i < rest.length; i++) ...[
                      if (i == 0 || !_sameDay(rest[i - 1].start, rest[i].start))
                        _SectionLabel(fmtDay(rest[i].start, now: now)),
                      LiveClassTile(item: rest[i], onJoin: () => join(rest[i])),
                    ],
                  ],
                  if (ended.isNotEmpty) ...[
                    const _SectionLabel('Earlier'),
                    for (final c in ended)
                      LiveClassTile(item: c, onJoin: () => join(c)),
                  ],
                  SizedBox(height: 8.h),
                  Text(
                    'Join on Google Meet: opens 10 minutes before the start and closes when the class ends.',
                    style: T.small,
                    textAlign: TextAlign.center,
                  ),
                ],
              );
            },
          ),
        ),
      ],
    ),
  );
}

bool _sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;

class _SectionLabel extends StatelessWidget {
  const _SectionLabel(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 16.h, 2.w, 8.h),
    child: Text(
      text.toUpperCase(),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: T.capsMuted.copyWith(fontSize: 11.sp, letterSpacing: .6),
    ),
  );
}

/// Count tile of the stats row (teacher live classes).
class _Stat extends StatelessWidget {
  const _Stat({
    required this.value,
    required this.label,
    required this.icon,
    required this.tone,
  });
  final int value;
  final String label;
  final IconData icon;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(tone);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.lg),
        border: Border.all(color: C.border),
      ),
      child: Row(
        children: [
          Container(
            width: 30.r,
            height: 30.r,
            decoration: BoxDecoration(
              color: tone == Tone.brand ? C.primarySoft : c.bg,
              borderRadius: BorderRadius.circular(R.sm),
            ),
            child: Icon(icon, size: 16.r, color: c.fg),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('$value', style: T.h3.copyWith(height: 1.1)),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: T.small.copyWith(fontSize: 10.5.sp),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
