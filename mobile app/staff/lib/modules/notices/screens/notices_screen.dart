import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../bloc/notices_bloc.dart';
import 'widgets/notice_tile.dart';

/// Published school notices addressed to staff (and transport, for bus helpers).
class NoticesScreen extends StatelessWidget {
  const NoticesScreen({super.key});

  @override
  Widget build(BuildContext context) => DetailScaffold(
    title: 'Notices',
    subtitle: 'From the school office',
    fallbackRoute: RoutePaths.home,
    body: DataView<NoticesBloc, List<Notice>>(
      create: () => getIt<NoticesBloc>(),
      isEmpty: (l) => l.isEmpty,
      emptyTitle: 'No notices',
      emptyHint: 'Notices the office publishes for staff appear here.',
      emptyIcon: Icons.campaign_outlined,
      builder: (context, notices) => ListView(
        padding: EdgeInsets.all(16.w),
        children: [for (final n in notices) NoticeTile(notice: n)],
      ),
    ),
  );
}
