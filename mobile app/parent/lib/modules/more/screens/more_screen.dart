import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../constants/app_constants.dart';
import '../../../core/bloc/child_data_bloc.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../auth/bloc/auth_bloc.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/models/family_models.dart';
import '../../family/screens/widgets/parent_tab_header.dart';
import '../../gate_pass/repositories/gate_pass_repository_interface.dart';
import '../../home/bloc/home_bloc.dart';
import '../../home/models/home_models.dart';
import '../../live_classes/models/live_class_models.dart';
import '../../notifications/screens/widgets/notification_bell.dart';
import 'widgets/more_module_card.dart';

/// One link of the More hub.
class MoreLink {
  const MoreLink(this.icon, this.title, this.subtitle, this.route, {this.tone = Tone.brand});
  final IconData icon;
  final String title, subtitle, route;

  /// Colour of the icon tile.
  final Tone tone;
}

/// The selected child's records and services.
const moreStudentLinks = [
  MoreLink(Icons.badge_outlined, 'Student Profile', 'Identity & records', RoutePaths.studentProfile),
  MoreLink(Icons.workspace_premium_outlined, 'Certificates', 'Awards & bonafide', RoutePaths.certificates, tone: Tone.warning),
  MoreLink(Icons.co_present_outlined, 'Teachers', 'Faculty list', RoutePaths.teachers, tone: Tone.success),
  MoreLink(Icons.directions_bus_outlined, 'Track Live', 'School bus', RoutePaths.trackLive, tone: Tone.purple),
];

/// Classes, tests and leave.
const moreClassLinks = [
  MoreLink(Icons.videocam_outlined, 'Live Classes', 'Join online classes on Google Meet', RoutePaths.liveClasses, tone: Tone.danger),
  MoreLink(Icons.event_note_outlined, 'Exam Timetable', 'Papers with day, time and room', RoutePaths.examTimetable),
  MoreLink(Icons.assignment_turned_in_outlined, 'Assignment Marks', 'Marks in graded assignments', RoutePaths.assignmentMarks, tone: Tone.purple),
  MoreLink(Icons.calendar_month_outlined, 'Academic Calendar', 'Terms, exams and holidays', RoutePaths.academicCalendar, tone: Tone.success),
  MoreLink(Icons.quiz_outlined, 'Online Tests', 'Take tests and see scores', RoutePaths.tests, tone: Tone.purple),
  MoreLink(Icons.edit_calendar_outlined, 'Apply Leave', 'Send a leave request to the class teacher', RoutePaths.leaveApply, tone: Tone.warning),
  MoreLink(Icons.beach_access_outlined, 'Leave History', 'Applications and their status', RoutePaths.leave, tone: Tone.success),
];

/// School communication.
const moreCommunicationLinks = [
  MoreLink(Icons.campaign_outlined, 'Circulars', 'School notices and announcements', RoutePaths.circulars, tone: Tone.warning),
  MoreLink(Icons.groups_2_outlined, 'Meetings', 'Parent-teacher meetings', RoutePaths.ptm),
  MoreLink(Icons.notifications_none_rounded, 'Notifications', 'Circulars, alerts and reminders', RoutePaths.notifications, tone: Tone.purple),
];

/// The guardian's account.
const moreAccountLinks = [
  MoreLink(Icons.privacy_tip_outlined, 'Privacy Policy', 'How the school uses your data', RoutePaths.privacyPolicy, tone: Tone.success),
];

/// More tab (teacher app's More): the guardian's profile card, then every screen without a tab as grouped rows
/// with a colour per tool and live status pills, then sign out.
class MoreScreen extends StatelessWidget {
  const MoreScreen({super.key});

  Future<void> signOut(BuildContext context) async {
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: 'Sign out?',
      message: 'You will need to sign in again to see your children\'s updates.',
      confirm: 'Sign out',
      danger: true,
    );
    if (!ok || !context.mounted) return;
    context.read<FamilyBloc>().add(const ClearFamily());
    context.read<AuthBloc>().add(const LogoutRequested());
  }

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: C.surface,
    child: Column(
      children: [
        const ParentTabHeader(title: 'More', avatar: true),
        Expanded(
          child: BlocBuilder<FamilyBloc, FamilyState>(
            buildWhen: (a, b) => a.selected?.id != b.selected?.id,
            builder: (context, family) {
              final child = family.selected;
              // the Home summary (cache-first) gives the status pills; without a child the rows show none
              if (child == null) return _MoreBody(onSignOut: () => signOut(context));
              return BlocProvider<HomeBloc>(
                key: ValueKey('more:${child.id}'),
                create: (_) => getIt<HomeBloc>()..add(LoadChildData(child.id)),
                child: BlocBuilder<HomeBloc, DataState<HomeSummary>>(
                  builder: (context, s) => _MoreBody(summary: s.data, onSignOut: () => signOut(context)),
                ),
              );
            },
          ),
        ),
      ],
    ),
  );
}

class _MoreBody extends StatelessWidget {
  const _MoreBody({this.summary, required this.onSignOut});
  final HomeSummary? summary;
  final VoidCallback onSignOut;

  @override
  Widget build(BuildContext context) {
    final family = context.watch<FamilyBloc>().state;
    final s = summary;
    final now = DateTime.now();
    (String, Tone)? pill(int? n, String word, Tone tone) => n == null || n == 0 ? null : ('$n $word', tone);

    // live status pill per route
    final live = s?.nextLiveClass;
    final badges = <String, (String, Tone)?>{
      RoutePaths.tests: pill(s?.liveTests?.length, 'live', Tone.purple),
      if (live != null)
        RoutePaths.liveClasses: live.statusAt(now) == LiveStatus.live
            ? ('Live now', Tone.success)
            : ('Next: ${sameDay(live.start, now) ? fmtClock(live.start) : fmtShort(live.start)}', Tone.brand),
      RoutePaths.leave: pill(s?.pendingLeaves, 'pending', Tone.warning),
      RoutePaths.circulars: pill(s?.noticesToAck.length, 'to acknowledge', Tone.brand),
      if (s?.bus != null) RoutePaths.trackLive: ('Bus ${s!.bus!.busNo}', Tone.success),
    };

    Widget row(MoreLink l, {(String, Tone)? badge}) {
      final b = badge ?? badges[l.route];
      return MoreRow(
        key: Key('more-${l.route}'),
        icon: l.icon,
        title: l.title,
        subtitle: l.route == RoutePaths.studentProfile && family.selected != null
            ? '${family.selected!.name} • Class ${family.selected!.className}'
            : l.subtitle,
        tone: l.tone,
        badge: b?.$1,
        badgeTone: b?.$2 ?? Tone.neutral,
        onTap: () => context.push(l.route),
      );
    }

    return AppTabBody(
      children: [
        _ProfileStrip(guardian: family.guardian, children: family.children),
        MoreGroup(title: 'Student', rows: [for (final l in moreStudentLinks) row(l)]),
        StreamBuilder<bool>(
          stream: getIt<IGatePassRepository>().watchEnabled(),
          builder: (_, gpSnap) => MoreGroup(
            title: 'Attendance & Classes',
            rows: [
              for (final l in moreClassLinks) row(l),
              if (gpSnap.data == true)
                row(const MoreLink(Icons.exit_to_app_rounded, 'Gate Pass', 'Early pickup & campus outpass', RoutePaths.gatePass, tone: Tone.brand)),
            ],
          ),
        ),
        MoreGroup(
          title: 'Communication',
          rows: [
            for (final l in moreCommunicationLinks)
              if (l.route == RoutePaths.notifications)
                UnreadNotificationsBuilder(builder: (_, unread) => row(l, badge: unread > 0 ? ('$unread unread', Tone.purple) : null))
              else
                row(l),
          ],
        ),
        MoreGroup(title: 'Account', rows: [for (final l in moreAccountLinks) row(l)]),
        SizedBox(height: 14.h),
        AppCard(
          radius: R.xl,
          padding: EdgeInsets.zero,
          child: MoreRow(
            key: const Key('more-sign-out'),
            icon: Icons.logout_rounded,
            title: 'Sign out',
            subtitle: 'Leave this device',
            tone: Tone.danger,
            danger: true,
            onTap: onSignOut,
          ),
        ),
        SizedBox(height: 16.h),
        Center(
          child: Text(
            '${AppConstants.schoolName}\n${academicYearLabel(now)}',
            textAlign: TextAlign.center,
            style: T.small.copyWith(color: C.muted),
          ),
        ),
      ],
    );
  }
}

/// Who is signed in and whose parent they are, with a shortcut to My Profile.
class _ProfileStrip extends StatelessWidget {
  const _ProfileStrip({required this.guardian, required this.children});
  final Guardian? guardian;
  final List<Child> children;

  @override
  Widget build(BuildContext context) {
    final name = guardian?.name ?? 'Parent';
    final kids = children.map((c) => c.firstName).toList();
    final line = [
      if ((guardian?.relation ?? '').isNotEmpty) guardian!.relation,
      if (kids.isNotEmpty) 'Parent of ${kids.length <= 2 ? kids.join(' & ') : '${kids.length} children'}',
    ].join(' • ');
    return Semantics(
      button: true,
      label: '$name. $line. View profile and settings',
      excludeSemantics: true,
      child: PanelCard(
        key: const Key('more-profile-card'),
        padding: EdgeInsets.all(14.r),
        onTap: () => context.push(RoutePaths.profile),
        child: Row(
          children: [
            Avatar(name, size: 52, online: true),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(name, style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                  if (line.isNotEmpty) ...[
                    SizedBox(height: 2.h),
                    Text(line, style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
                  ],
                  SizedBox(height: 6.h),
                  Text('View profile & settings', style: T.smallStrong.copyWith(color: C.primary)),
                ],
              ),
            ),
            Icon(Icons.chevron_right_rounded, color: C.primary, size: 24.r),
          ],
        ),
      ),
    );
  }
}
