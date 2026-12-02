import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../../../utils/services/link_launcher.dart';
import '../../bloc/live_classes_bloc.dart';
import '../../models/live_class_models.dart';

/// Records the join and opens the Meet link externally; if that fails, shows the link with a copy action
/// (DATA_CONTRACT section 6). Needs a [LiveClassesBloc] above [context].
Future<void> joinLiveClass(BuildContext context, LiveClass c) async {
  context.read<LiveClassesBloc>().add(JoinLiveClass(c.id));
  final opened = await getIt<LinkLauncher>().open(c.link);
  if (opened || !context.mounted) return;
  await showAppSheet<void>(
    context,
    title: 'Could not open Google Meet',
    subtitle: 'Copy the link and open it in your browser.',
    builder: (ctx) => Column(
      children: [
        AppInfoTile(
          icon: Icons.link_rounded,
          label: 'MEET LINK',
          value: c.link,
          onCopy: () {
            Clipboard.setData(ClipboardData(text: c.link));
            AppDialogs.showSnackBar(ctx, message: 'Link copied');
          },
        ),
      ],
    ),
  );
}

/// Status pill text and tone of a class at [now].
(String, Tone) liveStatusOf(LiveClass c, DateTime now) =>
    switch (c.statusAt(now)) {
      LiveStatus.live => ('Live now', Tone.success),
      LiveStatus.upcoming => (
        c.canJoinAt(now) ? 'Starting soon' : 'Upcoming',
        Tone.brand,
      ),
      LiveStatus.ended => ('Ended', Tone.neutral),
    };

/// Rebuilds every 15 seconds so the status and the Join button follow the clock.
mixin _Ticking<T extends StatefulWidget> on State<T> {
  DateTime Function()? get clockFn;
  late DateTime now = (clockFn ?? DateTime.now)();
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 15), (_) {
      if (mounted) setState(() => now = (clockFn ?? DateTime.now)());
    });
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}

/// The featured "up next" class (teacher live classes): a brand gradient header with the status, title,
/// subject and teacher, day, time and duration, then class notes and a Join button that is enabled from
/// 10 minutes before the start until the class ends. Refreshes itself every 15 seconds.
class LiveClassCard extends StatefulWidget {
  const LiveClassCard({
    super.key,
    required this.item,
    required this.onJoin,
    this.clock,
  });
  final LiveClass item;
  final VoidCallback onJoin;

  /// Injectable clock for tests.
  final DateTime Function()? clock;

  @override
  State<LiveClassCard> createState() => _LiveClassCardState();
}

class _LiveClassCardState extends State<LiveClassCard> with _Ticking {
  @override
  DateTime Function()? get clockFn => widget.clock;

  @override
  Widget build(BuildContext context) {
    final c = widget.item;
    final status = c.statusAt(now);
    final canJoin = c.canJoinAt(now);
    final live = status == LiveStatus.live;
    final (label, _) = liveStatusOf(c, now);
    final white70 = Colors.white.withValues(alpha: .78);
    Widget meta(IconData icon, String text) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14.r, color: white70),
        SizedBox(width: 5.w),
        Flexible(
          child: Text(
            text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: T.small.copyWith(color: Colors.white, fontSize: 12.sp),
          ),
        ),
      ],
    );
    return Container(
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.xl),
        border: Border.all(color: C.border),
        boxShadow: [
          BoxShadow(
            color: C.primary.withValues(alpha: .12),
            blurRadius: 18,
            offset: const Offset(0, 6),
          ),
        ],
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 16.h),
            decoration: BoxDecoration(
              gradient: status == LiveStatus.ended
                  ? const LinearGradient(colors: [C.slate, C.slateDark])
                  : const LinearGradient(
                      begin: Alignment.topLeft,
                      end: Alignment.bottomRight,
                      colors: [C.primary, C.primaryDark],
                    ),
              borderRadius: BorderRadius.vertical(top: Radius.circular(R.xl)),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  padding: EdgeInsets.symmetric(
                    horizontal: 10.w,
                    vertical: 5.h,
                  ),
                  decoration: BoxDecoration(
                    color: live
                        ? C.danger
                        : Colors.white.withValues(alpha: .18),
                    borderRadius: BorderRadius.circular(R.pill),
                  ),
                  child: Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 6.r,
                        height: 6.r,
                        decoration: const BoxDecoration(
                          color: Colors.white,
                          shape: BoxShape.circle,
                        ),
                      ),
                      SizedBox(width: 6.w),
                      Text(
                        label,
                        style: T.smallStrong.copyWith(
                          color: Colors.white,
                          fontSize: 11.5.sp,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(height: 10.h),
                Text(
                  c.title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: T.h2.copyWith(color: Colors.white),
                ),
                SizedBox(height: 4.h),
                Text(
                  '${c.subject} • ${c.teacher}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: T.small.copyWith(color: white70, fontSize: 12.5.sp),
                ),
                SizedBox(height: 12.h),
                Wrap(
                  spacing: 14.w,
                  runSpacing: 6.h,
                  children: [
                    meta(Icons.event_rounded, fmtDay(c.start, now: now)),
                    meta(
                      Icons.schedule_rounded,
                      '${fmtClock(c.start)} – ${fmtClock(c.endsAt)} • ${c.mins} min',
                    ),
                    meta(Icons.videocam_outlined, 'Google Meet'),
                  ],
                ),
              ],
            ),
          ),
          Padding(
            padding: EdgeInsets.all(14.r),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (c.materials.isNotEmpty) ...[
                  Text('CLASS NOTES', style: T.capsMuted),
                  for (final m in c.materials)
                    Padding(
                      padding: EdgeInsets.only(top: 6.h),
                      child: AppFileChip(
                        name: m.name,
                        size: m.size,
                        onTap: () => getIt<LinkLauncher>().open(m.url),
                      ),
                    ),
                  SizedBox(height: 12.h),
                ],
                if (status != LiveStatus.ended)
                  AppButton(
                    canJoin
                        ? 'Join on Google Meet'
                        : 'Join opens at ${fmtClock(c.opensAt)}',
                    icon: canJoin
                        ? Icons.videocam_rounded
                        : Icons.lock_clock_outlined,
                    onPressed: canJoin ? widget.onJoin : null,
                  )
                else
                  Row(
                    children: [
                      Icon(
                        Icons.check_circle_outline_rounded,
                        size: 16.r,
                        color: C.slate,
                      ),
                      SizedBox(width: 6.w),
                      Expanded(
                        child: Text('This class has ended.', style: T.small),
                      ),
                    ],
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Compact class row (teacher session tile): date block, title, subject and teacher, time and notes count,
/// status pill and a small Join button while the room is open.
class LiveClassTile extends StatefulWidget {
  const LiveClassTile({super.key, required this.item, required this.onJoin});
  final LiveClass item;
  final VoidCallback onJoin;

  @override
  State<LiveClassTile> createState() => _LiveClassTileState();
}

class _LiveClassTileState extends State<LiveClassTile> with _Ticking {
  @override
  DateTime Function()? get clockFn => null;

  Future<void> _notes() => showAppSheet<void>(
    context,
    title: 'Class notes',
    subtitle: widget.item.title,
    builder: (ctx) => Column(
      children: [
        for (final m in widget.item.materials)
          Padding(
            padding: EdgeInsets.only(bottom: 8.h),
            child: AppFileChip(
              name: m.name,
              size: m.size,
              onTap: () => getIt<LinkLauncher>().open(m.url),
            ),
          ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final c = widget.item;
    final ended = c.statusAt(now) == LiveStatus.ended;
    final open = c.canJoinAt(now);
    final (label, tone) = liveStatusOf(c, now);
    final tc = toneColors(ended ? Tone.neutral : Tone.brand);
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        padding: EdgeInsets.all(12.r),
        onTap: c.materials.isEmpty ? null : _notes,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 48.r,
                  padding: EdgeInsets.symmetric(vertical: 6.h),
                  decoration: BoxDecoration(
                    color: ended ? tc.bg : C.primarySoft,
                    borderRadius: BorderRadius.circular(R.md),
                  ),
                  child: Column(
                    children: [
                      Text(
                        '${c.start.day}',
                        style: T.h3.copyWith(color: tc.fg, height: 1.1),
                      ),
                      Text(
                        DateFormat('MMM').format(c.start).toUpperCase(),
                        style: T.small.copyWith(
                          color: tc.fg,
                          fontSize: 10.sp,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        c.title,
                        style: T.bodyStrong,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      SizedBox(height: 2.h),
                      Text(
                        '${c.subject} • ${c.teacher}',
                        style: T.small,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      SizedBox(height: 6.h),
                      Row(
                        children: [
                          Icon(
                            Icons.schedule_rounded,
                            size: 13.r,
                            color: C.slate,
                          ),
                          SizedBox(width: 4.w),
                          Flexible(
                            child: Text(
                              '${fmtClock(c.start)} – ${fmtClock(c.endsAt)}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: T.small.copyWith(
                                color: C.ink,
                                fontSize: 11.5.sp,
                              ),
                            ),
                          ),
                          if (c.materials.isNotEmpty) ...[
                            SizedBox(width: 10.w),
                            Icon(
                              Icons.attach_file_rounded,
                              size: 13.r,
                              color: C.slate,
                            ),
                            SizedBox(width: 2.w),
                            Text(
                              '${c.materials.length}',
                              style: T.small.copyWith(fontSize: 11.5.sp),
                            ),
                          ],
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
            Padding(
              padding: EdgeInsets.only(left: 60.w, top: 8.h),
              child: Row(
                children: [
                  Flexible(
                    child: Pill(label, tone: tone, dot: label == 'Live now'),
                  ),
                  const Spacer(),
                  if (open)
                    AppButton(
                      'Join',
                      icon: Icons.videocam_rounded,
                      small: true,
                      expand: false,
                      onPressed: widget.onJoin,
                    )
                  else if (!ended)
                    Text(
                      'Opens ${fmtClock(c.opensAt)}',
                      style: T.small.copyWith(fontSize: 11.sp),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
