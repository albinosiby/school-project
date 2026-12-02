import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../consent/bloc/consent_bloc.dart';
import '../../consent/screens/widgets/consent_sheet.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/models/family_models.dart';
import '../../family/screens/widgets/parent_tab_header.dart';
import '../../live_classes/bloc/live_classes_bloc.dart';
import '../../live_classes/screens/widgets/live_class_card.dart';
import '../../notices/screens/widgets/latest_circular_card.dart';
import '../bloc/home_bloc.dart';
import '../models/home_models.dart';
import 'widgets/home_attention.dart';
import 'widgets/home_bus_card.dart';
import 'widgets/home_child_card.dart';
import 'widgets/home_schedule.dart';

/// Home tab, laid out like the teacher app's: greeting with the date and the selected child, the child's
/// status card (today's attendance, term %), the bus when the child rides one, four quick actions, one list of
/// everything that needs the parent, today's periods as horizontal cards, the live class, the latest circular
/// and support.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<LiveClassesBloc>(
    create: (_) => getIt<LiveClassesBloc>(), // only used to record Join taps
    child: _ConsentOnHome(
      child: ColoredBox(
        color: C.surface,
        child: Column(
          children: [
            const ParentTabHeader(title: 'Edvio Parent', eyebrow: 'EDUADMIN', bell: true, semanticLabel: 'Home, Edvio Parent'),
            Expanded(
              child: ChildDataView<HomeBloc, HomeSummary>(
                create: () => getIt<HomeBloc>(),
                builder: (context, s, child) => _HomeBody(summary: s, child: child),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Loads the guardian's consent and asks for it once when none is recorded (data contract 13.3).
class _ConsentOnHome extends StatefulWidget {
  const _ConsentOnHome({required this.child});
  final Widget child;
  @override
  State<_ConsentOnHome> createState() => _ConsentOnHomeState();
}

class _ConsentOnHomeState extends State<_ConsentOnHome> {
  @override
  void initState() {
    super.initState();
    getIt<ConsentBloc>().add(const LoadConsent());
  }

  @override
  Widget build(BuildContext context) => BlocProvider<ConsentBloc>.value(
    value: getIt<ConsentBloc>(),
    child: ConsentGate(child: widget.child),
  );
}

class _HomeBody extends StatelessWidget {
  const _HomeBody({required this.summary, required this.child});
  final HomeSummary summary;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final s = summary;
    void timetable() => context.go(RoutePaths.academicsSection('timetable'));
    final today = <Widget>[
      _Greeting(child: child, now: now),
      SizedBox(height: 14.h),
      HomeChildCard(child: child, summary: s),
      if (s.bus != null) ...[SizedBox(height: 14.h), HomeBusCard(trip: s.bus!)],
      SizedBox(height: 16.h),
      const _QuickActions(),
    ];
    final schedule = <Widget>[
      SectionHeader("Today's Schedule", icon: Icons.calendar_today_outlined, action: 'Timetable', onAction: timetable),
      HomeSchedule(periods: s.periods, isSchoolDay: s.isSchoolDay, now: now, onTap: timetable),
      if (s.nextLiveClass != null) ...[
        SectionHeader('Live Class', icon: Icons.videocam_outlined, action: 'All', onAction: () => context.push(RoutePaths.liveClasses)),
        LiveClassCard(item: s.nextLiveClass!, onJoin: () => joinLiveClass(context, s.nextLiveClass!)),
      ],
      const LatestCircularCard(),
    ];
    final attention = <Widget>[
      SectionHeader('Needs your attention', icon: Icons.assignment_late_outlined, action: 'Homework', onAction: () => context.go(RoutePaths.academicsSection('homework'))),
      HomeAttentionCard(summary: s, now: now),
    ];
    return AppTabBody(
      // phones: one column; wide screens: today and the schedule on the left, the to-do list on the right
      narrow: [...today, ...attention, ...schedule],
      side: attention,
      children: [...today, ...schedule],
    );
  }
}

/// "Good evening, Mr. Rajesh", the date and academic year, and which child Home is showing.
class _Greeting extends StatelessWidget {
  const _Greeting({required this.child, required this.now});
  final Child child;
  final DateTime now;

  String _hello() => now.hour < 12 ? 'Good morning' : (now.hour < 17 ? 'Good afternoon' : 'Good evening');

  @override
  Widget build(BuildContext context) {
    final guardian = context.select<FamilyBloc, String>((b) => b.state.guardian?.name ?? 'Parent');
    final short = guardian.split(' ').take(2).join(' ');
    return Semantics(
      header: true,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 4.h, horizontal: 2.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${_hello()}, $short', style: T.h1, maxLines: 1, overflow: TextOverflow.ellipsis),
            SizedBox(height: 2.h),
            Text('${DateFormat('EEEE, d MMM').format(now)} • ${academicYearLabel(now)}', style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
              'Viewing ${child.name} • Class ${child.className}',
              style: T.small.copyWith(color: C.primary),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }
}

class _QuickActions extends StatelessWidget {
  const _QuickActions();

  @override
  Widget build(BuildContext context) {
    final items = [
      (Icons.account_balance_wallet_outlined, 'Pay Fees', Tone.brand, () => context.go(RoutePaths.fees)),
      (Icons.event_busy_outlined, 'Apply\nLeave', Tone.warning, () => context.push(RoutePaths.leaveApply)),
      (Icons.forum_outlined, 'Teacher\nChat', Tone.purple, () => context.go(RoutePaths.messages)),
      (Icons.workspace_premium_outlined, 'Behaviour', Tone.success, () => context.push(RoutePaths.behaviour)),
    ];
    return Row(
      children: [
        for (final i in items)
          Expanded(
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 4.w),
              child: Semantics(
                button: true,
                label: i.$2.replaceAll('\n', ' '),
                excludeSemantics: true,
                // one fixed height for all four, whatever the label length
                child: SizedBox(
                  height: 100.h,
                  child: AppCard(
                    onTap: i.$4,
                    radius: R.lg,
                    padding: EdgeInsets.symmetric(vertical: 10.h, horizontal: 4.w),
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        IconTile(i.$1, tone: i.$3, size: 40),
                        SizedBox(height: 8.h),
                        SizedBox(
                          height: 30.h,
                          child: Center(
                            child: Text(
                              i.$2,
                              textAlign: TextAlign.center,
                              style: T.smallStrong.copyWith(fontSize: 11.5.sp, height: 1.2),
                              maxLines: 2,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
      ],
    );
  }
}
