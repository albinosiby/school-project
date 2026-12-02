import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/link_launcher.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/leave_bloc.dart';
import '../models/leave_models.dart';

Tone leaveTone(LeaveStatus s) => switch (s) {
  LeaveStatus.pending => Tone.warning,
  LeaveStatus.approved => Tone.success,
  LeaveStatus.rejected => Tone.danger,
};

/// What the school did to the register for an approved leave (functions/leaveExcuse.js).
String leaveExcusedText(int marks) => marks == 0
    ? 'Approved. No absences had been marked on these dates.'
    : 'Approved. $marks absence ${marks == 1 ? 'entry' : 'entries'} on these dates now show as Excused.';

class LeaveScreen extends StatelessWidget {
  const LeaveScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Leave history',
    subtitle: 'Applications and their status',
    fallbackRoute: RoutePaths.more,
    bottom: AppButton(
      'Apply for leave',
      icon: Icons.add_rounded,
      onPressed: () => context.push(RoutePaths.leaveApply),
    ),
    // short (landscape, or under the apply form with the keyboard up): drop the fixed-height child switcher so the
    // scrolling list keeps the space instead of the page overflowing
    body: LayoutBuilder(
      builder: (context, box) => Column(
        children: [
          if (box.maxHeight >= 260) const ChildSwitcher(),
          Expanded(
            child: ChildDataView<LeaveBloc, List<LeaveRequest>>(
              create: () => getIt<LeaveBloc>(),
              isEmpty: (d) => d.isEmpty,
              emptyTitle: 'No leave applications',
              emptyHint:
                  'Tap "Apply for leave" to send one to the class teacher.',
              emptyIcon: Icons.beach_access_outlined,
              builder: (context, data, child) {
                final upcoming = data
                    .where((r) => !dateOnly(r.to).isBefore(today()))
                    .toList();
                final past = data
                    .where((r) => dateOnly(r.to).isBefore(today()))
                    .toList();
                return ListView(
                  padding: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 24.h),
                  children: [
                    _SummaryCard(data: data),
                    if (upcoming.isNotEmpty) ...[
                      _Heading('Upcoming leave', count: upcoming.length),
                      for (final r in upcoming) _LeaveCard(r),
                    ],
                    if (past.isNotEmpty) ...[
                      _Heading('Past leaves', count: past.length),
                      for (final r in past) _LeaveCard(r),
                    ],
                  ],
                );
              },
            ),
          ),
        ],
      ),
    ),
  );
}

class _Heading extends StatelessWidget {
  const _Heading(this.title, {required this.count});
  final String title;
  final int count;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 20.h, 2.w, 10.h),
    child: Row(
      children: [
        Expanded(child: Text(title, style: T.h3)),
        Pill('$count', tone: Tone.neutral),
      ],
    ),
  );
}

/// Panel at the top of the history (teacher "LEAVE BALANCE" card): total applications and status counts.
class _SummaryCard extends StatelessWidget {
  const _SummaryCard({required this.data});
  final List<LeaveRequest> data;

  @override
  Widget build(BuildContext context) {
    int count(LeaveStatus s) => data.where((r) => r.status == s).length;
    final days = data
        .where((r) => r.status != LeaveStatus.rejected)
        .fold<int>(0, (a, r) => a + r.workingDays);
    return PanelCard(
      padding: EdgeInsets.all(16.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(Icons.event_note_rounded, size: 44),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('LEAVE HISTORY', style: T.capsMuted),
                    SizedBox(height: 2.h),
                    Text.rich(
                      TextSpan(
                        children: [
                          TextSpan(text: '${data.length}', style: T.title),
                          TextSpan(
                            text:
                                ' application${data.length == 1 ? '' : 's'} • $days school day${days == 1 ? '' : 's'}',
                            style: T.body,
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 14.h),
          Row(
            children: [
              for (final st in LeaveStatus.values) ...[
                if (st.index > 0) SizedBox(width: 8.w),
                Expanded(
                  child: Container(
                    padding: EdgeInsets.symmetric(
                      horizontal: 10.w,
                      vertical: 8.h,
                    ),
                    decoration: BoxDecoration(
                      color: C.bg,
                      borderRadius: BorderRadius.circular(R.md),
                      border: Border.all(color: C.panelBorder),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          st.label.toUpperCase(),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: T.capsMuted.copyWith(fontSize: 9.5.sp),
                        ),
                        Text(
                          '${count(st)}',
                          style: T.h2.copyWith(
                            color: toneColors(leaveTone(st)).fg,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
          ),
        ],
      ),
    );
  }
}

/// Month / day block on the left of a leave card.
class _DateBlock extends StatelessWidget {
  const _DateBlock(this.d, {required this.tone});
  final DateTime d;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(tone);
    return Container(
      width: 48.r,
      padding: EdgeInsets.symmetric(vertical: 8.h),
      decoration: BoxDecoration(
        color: tone == Tone.brand ? C.primarySoft : c.bg,
        borderRadius: BorderRadius.circular(R.md),
      ),
      child: Column(
        children: [
          Text(
            DateFormat('MMM').format(d).toUpperCase(),
            style: T.capsMuted.copyWith(fontSize: 9.5.sp, color: c.fg),
          ),
          Text(
            '${d.day}',
            style: T.h2.copyWith(color: c.fg, fontWeight: FontWeight.w800),
          ),
        ],
      ),
    );
  }
}

class _LeaveCard extends StatelessWidget {
  const _LeaveCard(this.r);
  final LeaveRequest r;

  @override
  Widget build(BuildContext context) {
    final tone = leaveTone(r.status);
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                _DateBlock(r.from, tone: tone),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${r.type.label} • ${r.days} day${r.days == 1 ? '' : 's'}',
                        style: T.bodyStrong.copyWith(fontSize: 15.sp),
                      ),
                      SizedBox(height: 2.h),
                      Text(
                        r.from == r.to
                            ? fmtDate(r.from, year: true)
                            : '${fmtShort(r.from)} – ${fmtDate(r.to, year: true)}',
                        style: T.small,
                      ),
                      Text(
                        'Applied ${fmtShort(r.appliedOn)}',
                        style: T.small.copyWith(
                          fontSize: 11.sp,
                          color: C.muted,
                        ),
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                Pill(r.status.label, tone: tone, dot: true),
              ],
            ),
            SizedBox(height: 10.h),
            Text(
              r.reason,
              style: T.body.copyWith(color: C.ink, fontSize: 13.5.sp),
            ),
            if (r.attachment != null) ...[
              SizedBox(height: 10.h),
              AppFileChip(
                key: Key('leave-slip-${r.id}'),
                name: r.attachment!,
                sub: r.attachmentUrl == null
                    ? 'Attached (name only)'
                    : 'Tap to open',
                tone: Tone.brand,
                onTap: r.attachmentUrl == null
                    ? null
                    : () async {
                        final ok = await getIt<LinkLauncher>().open(
                          r.attachmentUrl!,
                        );
                        if (!ok && context.mounted) {
                          AppDialogs.showSnackBar(
                            context,
                            message: 'Could not open ${r.attachment}',
                          );
                        }
                      },
              ),
            ],
            if (r.status == LeaveStatus.approved && r.excusedMarks != null) ...[
              SizedBox(height: 10.h),
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.verified_outlined,
                    size: 15.r,
                    color: C.successDark,
                  ),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(
                      leaveExcusedText(r.excusedMarks!),
                      key: Key('leave-excused-${r.id}'),
                      style: T.small.copyWith(color: C.successDark),
                    ),
                  ),
                ],
              ),
            ],
            if (r.reviewerNote != null) ...[
              SizedBox(height: 10.h),
              Container(
                padding: EdgeInsets.all(10.r),
                decoration: BoxDecoration(
                  color: C.surface,
                  borderRadius: BorderRadius.circular(R.md),
                  border: Border.all(color: C.border),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Avatar(r.reviewer ?? 'Teacher', size: 32),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'TEACHER NOTE',
                            style: T.capsMuted.copyWith(fontSize: 9.5.sp),
                          ),
                          Text(
                            r.reviewerNote!,
                            style: T.body.copyWith(
                              color: C.ink,
                              fontSize: 13.sp,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ] else if (r.status == LeaveStatus.pending) ...[
              SizedBox(height: 10.h),
              Row(
                children: [
                  Icon(Icons.schedule_rounded, size: 14.r, color: C.muted),
                  SizedBox(width: 6.w),
                  Expanded(
                    child: Text(
                      'Awaiting the class teacher\'s decision.',
                      style: T.small,
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}
