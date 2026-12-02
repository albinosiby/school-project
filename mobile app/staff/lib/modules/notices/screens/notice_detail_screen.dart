import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../bloc/notices_bloc.dart';

/// One notice in full (also opened from a push with route `/notices/{id}`).
class NoticeDetailScreen extends StatelessWidget {
  const NoticeDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context) => DetailScaffold(
    title: 'Notice',
    fallbackRoute: RoutePaths.notices,
    body: DataView<NoticesBloc, List<Notice>>(
      create: () => getIt<NoticesBloc>(),
      builder: (context, notices) {
        final n = notices.where((x) => x.id == id).firstOrNull;
        if (n == null) {
          return const Center(child: AppEmptyState('Notice not found', hint: 'It may have been withdrawn or is not addressed to you.', icon: Icons.campaign_outlined));
        }
        return ListView(
          padding: EdgeInsets.all(16.w),
          children: [
            Wrap(spacing: 8.w, runSpacing: 6.h, children: [
              if (n.category.isNotEmpty) Pill(n.category, tone: Tone.brand),
              if (n.urgent) const Pill('Urgent', tone: Tone.danger),
              if (n.pinned) const Pill('Pinned', tone: Tone.neutral, icon: Icons.push_pin_rounded),
            ]),
            SizedBox(height: 12.h),
            Text(n.title, style: T.title),
            SizedBox(height: 8.h),
            Text(
              [if (n.author.isNotEmpty) n.author, if (n.sentAt != null) '${fmtDate(n.sentAt!, year: true)} · ${fmtClock(n.sentAt!)}', if (n.audience.isNotEmpty) n.audience].join(' · '),
              style: T.small,
            ),
            SizedBox(height: 16.h),
            AppSurfaceCard(child: SelectableText(n.body.isEmpty ? 'No details.' : n.body, style: T.body.copyWith(color: C.ink, height: 1.5))),
          ],
        );
      },
    ),
  );
}
