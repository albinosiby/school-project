import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../constants/app_constants.dart';
import '../../../design_system/design_system.dart';
import '../bloc/notices_bloc.dart';
import '../models/notice_models.dart';
import 'widgets/circular_widgets.dart';

/// One circular as a letter, like the teacher app's. Opening it marks it read (the guardian's notification row for
/// it turns read: the school's read receipt); the guardian acknowledges it from the bottom bar
/// (`com_notices/{id}/acks/{uid}`).
class CircularDetailScreen extends StatelessWidget {
  const CircularDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => NoticesScope(
    openId: id,
    builder: (context, s) {
      final c = s.data?.where((n) => n.id == id).firstOrNull;
      if (c == null) {
        return DetailScaffold(
          title: 'Circular',
          fallbackRoute: RoutePaths.circulars,
          body: s.data == null && !s.hasError
              ? const AppLoading(rows: 3)
              : const Center(
                  child: AppEmptyState(
                    'Circular not found',
                    hint: 'It may have been withdrawn by the school.',
                    icon: Icons.search_off_rounded,
                  ),
                ),
        );
      }
      final tone = toneColors(c.urgent ? Tone.danger : circularTone(c.group));
      return DetailScaffold(
        title: 'Circular',
        subtitle: c.ref,
        fallbackRoute: RoutePaths.circulars,
        bottom: _bottom(context, c),
        body: ListView(
          padding: EdgeInsets.fromLTRB(S.page, 16.h, S.page, 32.h),
          children: [
            _Letter(c: c, tone: tone),
            if (c.attachment != null) ...[
              SizedBox(height: 12.h),
              AppFileChip(
                name: c.attachment!,
                size: c.attachmentSize.isEmpty ? null : c.attachmentSize,
                sub: 'Attachment • ask the school office for a copy',
              ),
            ],
            SizedBox(height: 12.h),
            Row(
              children: [
                Icon(
                  c.acknowledged ? Icons.verified_outlined : Icons.mark_email_read_outlined,
                  size: 16.r,
                  color: c.acknowledged ? C.successDark : C.slate,
                ),
                SizedBox(width: 6.w),
                Expanded(
                  child: Text(
                    c.acknowledged
                        ? 'You acknowledged this circular'
                        : (c.needsAction ? 'Read • please acknowledge below' : 'Read'),
                    style: T.small.copyWith(color: c.acknowledged ? C.successDark : C.slate),
                  ),
                ),
                Pill(c.urgent ? 'Urgent' : c.groupLabel, tone: c.urgent ? Tone.danger : circularTone(c.group)),
              ],
            ),
          ],
        ),
      );
    },
  );

  Widget? _bottom(BuildContext context, Notice c) {
    if (c.acknowledged) {
      return Container(
        padding: EdgeInsets.symmetric(horizontal: 14.w, vertical: 12.h),
        decoration: BoxDecoration(color: C.successSoft, borderRadius: BorderRadius.circular(R.lg)),
        child: Row(
          children: [
            Icon(Icons.verified_rounded, color: C.successDark, size: 22.r),
            SizedBox(width: 10.w),
            Expanded(
              child: Text(
                c.ackAt == null
                    ? 'You acknowledged this circular'
                    : 'Acknowledged ${DateFormat('MMM d, h:mm a').format(c.ackAt!.toLocal())}',
                style: T.bodyStrong.copyWith(color: C.successDark),
              ),
            ),
          ],
        ),
      );
    }
    if (!c.needsAction) return null;
    return AppButton(
      'Acknowledge Circular',
      key: const ValueKey('acknowledge-circular'),
      icon: Icons.check_circle_outline_rounded,
      onPressed: () {
        context.read<NoticesBloc>().add(AcknowledgeNotice(c.id));
        AppDialogs.showSnackBar(context, message: 'Circular acknowledged');
      },
    );
  }
}

/// The circular as a letter: letterhead, ref and date, To / Subject, the message and the sign-off.
class _Letter extends StatelessWidget {
  const _Letter({required this.c, required this.tone});
  final Notice c;
  final ({Color bg, Color fg}) tone;

  @override
  Widget build(BuildContext context) {
    final label = T.small.copyWith(color: C.slate, fontSize: 12.sp);
    final strong = T.bodyStrong.copyWith(fontSize: 13.5.sp);
    return Container(
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.xl),
        border: Border.all(color: C.border),
        boxShadow: [BoxShadow(color: C.ink.withValues(alpha: .05), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(height: 5.h, color: c.urgent ? C.danger : C.primary),
          Padding(
            padding: EdgeInsets.fromLTRB(16.w, 14.h, 16.w, 18.h),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 44.r,
                      height: 44.r,
                      decoration: BoxDecoration(color: C.primarySoft, borderRadius: BorderRadius.circular(R.md)),
                      child: Icon(Icons.account_balance_rounded, color: C.primary, size: 22.r),
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            AppConstants.schoolName,
                            style: T.h3.copyWith(fontSize: 15.sp),
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          Text(
                            c.office.isEmpty ? 'Office circular' : c.office,
                            style: label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ],
                      ),
                    ),
                    if (c.urgent) const Pill('URGENT', tone: Tone.danger, icon: Icons.priority_high_rounded),
                  ],
                ),
                SizedBox(height: 12.h),
                Container(height: 1, color: C.border),
                SizedBox(height: 10.h),
                Row(
                  children: [
                    Expanded(child: Text('Ref: ${c.ref}', style: label, maxLines: 1, overflow: TextOverflow.ellipsis)),
                    Text('Date: ${DateFormat('d MMM yyyy').format(c.date)}', style: label),
                  ],
                ),
                SizedBox(height: 16.h),
                Center(
                  child: Text('CIRCULAR', style: T.caps.copyWith(color: tone.fg, letterSpacing: 4, fontSize: 13.sp)),
                ),
                SizedBox(height: 16.h),
                Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: 'To: ', style: label),
                      TextSpan(text: c.audience.isEmpty ? 'Parents and guardians' : c.audience, style: strong),
                    ],
                  ),
                ),
                SizedBox(height: 6.h),
                Text.rich(
                  TextSpan(
                    children: [
                      TextSpan(text: 'Subject: ', style: label),
                      TextSpan(text: c.title, style: strong.copyWith(fontSize: 15.sp, height: 1.35)),
                    ],
                  ),
                ),
                SizedBox(height: 14.h),
                SelectableText(
                  c.body.trim().isEmpty ? 'No message.' : c.body.trim(),
                  style: T.body.copyWith(color: C.ink, fontSize: 14.5.sp, height: 1.65),
                ),
                SizedBox(height: 22.h),
                Align(
                  alignment: Alignment.centerRight,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.end,
                    children: [
                      Text('Issued by', style: label),
                      SizedBox(height: 2.h),
                      Text(c.from.isEmpty ? 'School Office' : c.from, style: strong, textAlign: TextAlign.end),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
