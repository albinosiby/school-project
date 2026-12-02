import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../../config/routes/routes.dart';
import '../../../../core/bloc/child_data_bloc.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../../family/bloc/family_bloc.dart';
import '../../bloc/notices_bloc.dart';
import '../../models/notice_models.dart';

/// Tone of a circular group (Academic | Admin | Events | General), as in the teacher app.
Tone circularTone(String group) => switch (group) {
  'Academic' => Tone.brand,
  'Admin' => Tone.neutral,
  'Events' => Tone.success,
  _ => Tone.purple,
};

IconData circularIcon(String group) => switch (group) {
  'Academic' => Icons.menu_book_rounded,
  'Admin' => Icons.account_balance_outlined,
  'Events' => Icons.emoji_events_outlined,
  _ => Icons.campaign_outlined,
};

/// "Today", "Yesterday", "3 days ago", else "Nov 12, 2026".
String circularWhen(DateTime d, {DateTime? now}) {
  final diff = dateOnly(now ?? DateTime.now()).difference(dateOnly(d)).inDays;
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Yesterday';
  if (diff > 1 && diff < 7) return '$diff days ago';
  return DateFormat('MMM d, yyyy').format(d);
}

/// The message as one paragraph for a preview.
String circularPreview(String text) => text.replaceAll(RegExp(r'\s+'), ' ').trim();

/// Provides a [NoticesBloc] for the selected child (re-created when the child changes) and builds from its state.
class NoticesScope extends StatelessWidget {
  const NoticesScope({super.key, required this.builder, this.openId});
  final Widget Function(BuildContext context, NoticesState state) builder;

  /// A circular being opened: marked read once it is loaded.
  final String? openId;

  @override
  Widget build(BuildContext context) => BlocBuilder<FamilyBloc, FamilyState>(
    buildWhen: (a, b) => a.selected?.id != b.selected?.id || a.status != b.status,
    builder: (context, family) {
      final child = family.selected;
      if (child == null) {
        return builder(
          context,
          DataState<List<Notice>>(
            status: family.status == LoadStatus.loading ? LoadStatus.loading : LoadStatus.loaded,
            data: family.status == LoadStatus.loading ? null : const [],
          ),
        );
      }
      return BlocProvider<NoticesBloc>(
        key: ValueKey('notices:${child.id}'),
        create: (_) {
          final bloc = getIt<NoticesBloc>()..add(LoadChildData(child.id));
          if (openId != null) bloc.add(NoticeOpened(openId!));
          return bloc;
        },
        child: BlocBuilder<NoticesBloc, NoticesState>(builder: builder),
      );
    },
  );
}

/// One circular: group icon, title, a two-line preview, then group · when · sender, the attachment clip and
/// "To acknowledge" or the acknowledged badge.
class CircularTile extends StatelessWidget {
  const CircularTile(this.c, {super.key, this.highlight = false});
  final Notice c;

  /// The home card: one more line of the message.
  final bool highlight;

  @override
  Widget build(BuildContext context) {
    final tone = toneColors(c.urgent ? Tone.danger : circularTone(c.group));
    final unread = !c.read;
    final preview = circularPreview(c.body);
    final meta = T.small.copyWith(fontSize: 11.5.sp, color: C.slate);
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: Material(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.lg),
        child: InkWell(
          key: ValueKey('circular-${c.id}'),
          borderRadius: BorderRadius.circular(R.lg),
          onTap: () => context.push(RoutePaths.circular(c.id)),
          child: Container(
            padding: EdgeInsets.all(12.r),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(R.lg),
              border: Border.all(color: unread ? C.primary.withValues(alpha: .35) : C.border),
            ),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Container(
                  width: 38.r,
                  height: 38.r,
                  decoration: BoxDecoration(color: tone.bg, borderRadius: BorderRadius.circular(R.md)),
                  child: Icon(
                    c.urgent ? Icons.priority_high_rounded : circularIcon(c.group),
                    size: 19.r,
                    color: tone.fg,
                  ),
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: Text(
                              c.title,
                              style: T.bodyStrong.copyWith(
                                fontSize: 14.5.sp,
                                height: 1.3,
                                fontWeight: unread ? FontWeight.w800 : FontWeight.w600,
                              ),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (c.pinned)
                            Padding(
                              padding: EdgeInsets.only(left: 6.w, top: 2.h),
                              child: Icon(Icons.push_pin_rounded, size: 14.r, color: C.primary),
                            ),
                          if (unread)
                            Container(
                              width: 8.r,
                              height: 8.r,
                              margin: EdgeInsets.only(left: 6.w, top: 5.h),
                              decoration: const BoxDecoration(color: C.primary, shape: BoxShape.circle),
                            ),
                        ],
                      ),
                      if (preview.isNotEmpty) ...[
                        SizedBox(height: 3.h),
                        Text(
                          preview,
                          style: T.small.copyWith(fontSize: 12.5.sp, height: 1.4, color: C.ink.withValues(alpha: .72)),
                          maxLines: highlight ? 3 : 2,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ],
                      SizedBox(height: 8.h),
                      Row(
                        children: [
                          Text(
                            c.urgent ? 'Urgent' : c.groupLabel,
                            style: meta.copyWith(color: tone.fg, fontWeight: FontWeight.w700),
                          ),
                          Text('  ·  ${circularWhen(c.date)}', style: meta),
                          Expanded(
                            child: Text(
                              c.from.isEmpty ? '' : '  ·  ${c.from}',
                              style: meta,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          if (c.attachment != null) ...[
                            SizedBox(width: 6.w),
                            Icon(Icons.attach_file_rounded, size: 13.r, color: C.slate),
                          ],
                          SizedBox(width: 6.w),
                          if (c.requiresAck && c.acknowledged)
                            Tooltip(
                              message: 'Acknowledged',
                              child: Icon(Icons.verified_rounded, size: 16.r, color: C.successDark),
                            )
                          else if (c.needsAction)
                            Text(
                              'To acknowledge',
                              style: meta.copyWith(color: C.warningDark, fontWeight: FontWeight.w700),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
