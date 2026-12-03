import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../auth/bloc/auth_bloc.dart';
import '../../crew/bloc/crew_bloc.dart';
import '../../crew_attendance/bloc/crew_attendance_bloc.dart';
import '../../crew_attendance/models/crew_attendance_models.dart';
import '../../crew_leave/bloc/leave_bloc.dart';
import '../../crew_leave/models/leave_models.dart';
import '../../shared/widgets/check_in_card.dart';
import '../../shared/widgets/crew_widgets.dart';
import '../../shell/screens/widgets/staff_tab_header.dart';
import '../../staff_attendance/bloc/staff_attendance_bloc.dart';
import '../../staff_leave/bloc/staff_leave_bloc.dart';
import '../../staff_leave/screens/staff_leave_screen.dart' show fmtDays, leaveStatusTone;
import '../../tasks/screens/widgets/tasks_home_card.dart';
import '../../trips/bloc/trips_bloc.dart';
import '../../trips/models/trip_models.dart';
import '../../trips/screens/widgets/trip_card.dart';
import 'widgets/home_widgets.dart';

/// Home tab: greeting and date, today's check-in, leave status and the latest notices; bus helpers also see their bus
/// and today's trips.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final helper = context.select<AuthBloc, bool>((b) => b.state.user?.isHelper ?? false);
    return ColoredBox(
      color: C.surface,
      child: Column(children: [
        const StaffTabHeader(title: 'Edvio Staff', eyebrow: 'EDVIO', bell: true, semanticLabel: 'Home, Edvio Staff'),
        Expanded(child: helper ? const _HelperHome() : const _OfficeHome()),
      ]),
    );
  }
}

/// Everything on Home is live (snapshot listeners); pull to refresh only gives feedback.
Future<void> _refresh(BuildContext context) => Future<void>.delayed(const Duration(milliseconds: 400));

class _OfficeHome extends StatelessWidget {
  const _OfficeHome();

  @override
  Widget build(BuildContext context) => MultiBlocProvider(
    providers: [
      BlocProvider<StaffAttendanceActionBloc>(create: (_) => getIt<StaffAttendanceActionBloc>()),
    ],
    child: BlocListener<StaffAttendanceActionBloc, StaffActionState>(
      listener: (context, s) => showResult(context, error: s.error, done: s.done),
      child: Builder(
        builder: (context) => AppTabBody(
          onRefresh: () => _refresh(context),
          side: const [_OfficeLeaveStatus(), LatestNotices()],
          children: [
            const HomeGreeting(),
            SizedBox(height: 14.h),
            DataView<StaffAttendanceBloc, StaffAttendanceMonth>(
              create: () => getIt<StaffAttendanceBloc>(),
              dataKey: isoMonth(Clock.now()),
              nested: true,
              builder: (context, data) {
                final action = context.watch<StaffAttendanceActionBloc>();
                final t = data.today;
                return CheckInCard(
                  inTime: t?.inTime,
                  outTime: t?.outTime,
                  status: t?.status,
                  checkInBy: data.checkInBy,
                  earlyOut: t?.earlyOut ?? false,
                  busy: action.state.busy,
                  onCheckIn: () => action.add(const StaffCheckIn()),
                  onCheckOut: () => action.add(const StaffCheckOut()),
                );
              },
            ),
            SizedBox(height: 16.h),
            const TasksHomeCard(),
          ],
        ),
      ),
    ),
  );
}

class _OfficeLeaveStatus extends StatelessWidget {
  const _OfficeLeaveStatus();

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    SectionHeader('Leave', icon: Icons.event_note_outlined, action: 'Apply', onAction: () => context.push(RoutePaths.applyLeave)),
    SizedBox(height: 8.h),
    DataView<StaffLeaveBloc, LeaveOverview>(
      create: () => getIt<StaffLeaveBloc>(),
      nested: true,
      builder: (context, o) {
        final today = isoDay(Clock.now());
        final pending = o.nextPending;
        final upcoming = o.upcomingFrom(today);
        final left = o.balance.fold<double>(0, (a, b) => a + b.left);
        final (title, body, tone, status) = pending != null
            ? ('${pending.type} awaiting approval', '${pending.range} · ${fmtDays(pending.days)} day(s)', Tone.warning, pending.status)
            : upcoming != null
            ? (upcoming.covers(today) ? 'On leave today' : 'Upcoming leave', '${upcoming.type} · ${upcoming.range}', Tone.success, upcoming.status)
            : ('No leave planned', '${fmtDays(left)} days left across ${o.balance.length} leave types', Tone.brand, null);
        return StatusCard(
          icon: Icons.beach_access_rounded,
          title: title,
          body: body,
          tone: tone,
          badge: status == null ? null : Pill(status, tone: leaveStatusTone(status)),
          onTap: () => context.go(RoutePaths.leave),
        );
      },
    ),
    SizedBox(height: 16.h),
  ]);
}

class _HelperHome extends StatelessWidget {
  const _HelperHome();

  @override
  Widget build(BuildContext context) => MultiBlocProvider(
    providers: [
      BlocProvider<PunchBloc>(create: (_) => getIt<PunchBloc>()),
    ],
    child: BlocListener<PunchBloc, PunchState>(
      listener: (context, s) => showResult(context, error: s.error, done: s.done),
      child: Builder(
        builder: (context) => AppTabBody(
          onRefresh: () => _refresh(context),
          side: const [_HelperLeaveStatus(), LatestNotices()],
          children: [
            const HomeGreeting(),
            SizedBox(height: 14.h),
            DataView<CrewAttendanceBloc, CrewAttendance>(
              create: () => getIt<CrewAttendanceBloc>(),
              dataKey: isoMonth(Clock.now()),
              nested: true,
              builder: (context, data) {
                final punch = context.watch<PunchBloc>();
                final t = data.today;
                return CheckInCard(
                  inTime: t?.inTime,
                  outTime: t?.outTime,
                  status: t?.status,
                  checkInBy: data.checkInBy,
                  earlyOut: t?.earlyOut ?? false,
                  busy: punch.state.busy,
                  onCheckIn: () => punch.add(const PunchIn()),
                  onCheckOut: () => punch.add(const PunchOut()),
                  doneNote: 'Have a good evening. The office sees this day in Transport > Crew attendance.',
                );
              },
            ),
            SizedBox(height: 16.h),
            const _TodayOnBus(),
            const TasksHomeCard(),
          ],
        ),
      ),
    ),
  );
}

/// The helper's bus and today's two trips (tap one to mark students).
class _TodayOnBus extends StatelessWidget {
  const _TodayOnBus();

  @override
  Widget build(BuildContext context) => BlocBuilder<CrewBloc, DataState<CrewContext>>(
    builder: (context, state) {
      final ctx = state.data;
      if (ctx == null) return const SizedBox.shrink();
      final bus = ctx.bus;
      if (bus == null) {
        return Padding(
          padding: EdgeInsets.only(bottom: 16.h),
          child: const StatusCard(icon: Icons.no_transfer_rounded, title: 'No bus allotted yet', body: 'The transport office has not put you on a bus.', tone: Tone.warning),
        );
      }
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        SectionHeader("Today's trips", icon: Icons.route_outlined, action: bus.label, onAction: () => context.go(RoutePaths.bus)),
        SizedBox(height: 8.h),
        DataView<DayTripsBloc, List<Trip>>(
          create: () => getIt<DayTripsBloc>(),
          dataKey: '${bus.id}|${isoDay(Clock.now())}',
          nested: true,
          builder: (context, trips) => Column(children: [
            if (trips.isEmpty) AppSurfaceCard(child: Text('No trips today.', style: T.body)),
            for (final t in trips) ...[
              TripCard(trip: t, onTap: () => context.push(RoutePaths.trip(t.id)), featured: !t.isCompleted),
              SizedBox(height: 10.h),
            ],
          ]),
        ),
        SizedBox(height: 6.h),
      ]);
    },
  );
}

class _HelperLeaveStatus extends StatelessWidget {
  const _HelperLeaveStatus();

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
    SectionHeader('Leave', icon: Icons.event_note_outlined, action: 'Apply', onAction: () => context.push(RoutePaths.applyLeave)),
    SizedBox(height: 8.h),
    DataView<LeavesBloc, List<CrewLeave>>(
      create: () => getIt<LeavesBloc>(),
      nested: true,
      builder: (context, leaves) {
        final today = isoDay(Clock.now());
        final pending = leaves.where((l) => l.isPending).firstOrNull;
        final upcoming = (leaves.where((l) => l.status == 'Approved' && l.to.compareTo(today) >= 0).toList()..sort((a, b) => a.from.compareTo(b.from))).firstOrNull;
        final (title, body, tone, status) = pending != null
            ? ('${pending.type} leave awaiting approval', '${pending.from}${pending.to == pending.from ? '' : ' to ${pending.to}'} · ${pending.days} day(s)', Tone.warning, pending.status)
            : upcoming != null
            ? ('Upcoming leave', '${upcoming.type} · ${upcoming.from}${upcoming.to == upcoming.from ? '' : ' to ${upcoming.to}'}', Tone.success, upcoming.status)
            : ('No leave planned', 'Apply here; the transport office arranges a replacement.', Tone.brand, null);
        return StatusCard(
          icon: Icons.beach_access_rounded,
          title: title,
          body: body,
          tone: tone,
          badge: status == null ? null : Pill(status, tone: leaveTone(status)),
          onTap: () => context.go(RoutePaths.leave),
        );
      },
    ),
    SizedBox(height: 16.h),
  ]);
}
