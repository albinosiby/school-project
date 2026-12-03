import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/firebase/crew_session.dart' show isoDay, isoMonth;
import '../../crew/bloc/crew_bloc.dart';
import '../../crew_attendance/bloc/crew_attendance_bloc.dart';
import '../../crew_attendance/models/crew_attendance_models.dart';
import '../../live_location/screens/widgets/live_share_card.dart';
import '../../shared/widgets/crew_widgets.dart';
import '../../trips/bloc/trips_bloc.dart';
import '../../trips/models/trip_models.dart';
import '../../trips/screens/widgets/trip_card.dart';

/// Home tab, laid out like the parent and teacher apps: greeting with the date, the bus card, live location
/// sharing (during a trip), the next or live trip with its one primary action, the shift check-in, the bus helper
/// with Call, and four quick actions.
class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) => DriverTabPage(
    header: BlocBuilder<CrewBloc, DataState<CrewContext>>(
      buildWhen: (a, b) => a.data?.schoolName != b.data?.schoolName || a.data?.bus != b.data?.bus,
      builder: (context, s) {
        final ctx = s.data;
        final bus = ctx?.bus;
        return DriverTabHeader(
          title: 'Edvio Driver',
          eyebrow: (ctx?.schoolName.isNotEmpty ?? false) ? ctx!.schoolName.toUpperCase() : null,
          subtitle: bus == null ? 'School transport' : '${bus.label} • ${bus.routeName}',
          bell: true,
          semanticLabel: 'Home, Edvio Driver',
        );
      },
    ),
    body: CrewContextView(requireBus: false, builder: (context, ctx) => _HomeBody(ctx: ctx)),
  );
}

class _HomeBody extends StatelessWidget {
  const _HomeBody({required this.ctx});
  final CrewContext ctx;

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final bus = ctx.bus;
    final today = <Widget>[
      _Greeting(ctx: ctx, now: now),
      SizedBox(height: 14.h),
      if (bus == null)
        AppCard(
          radius: R.xl,
          padding: EdgeInsets.all(14.r),
          child: Row(
            children: [
              const IconTile(Icons.no_transfer_rounded, tone: Tone.warning, size: 44),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('No bus allotted yet', style: T.bodyStrong),
                    Text('The transport office assigns buses from the admin console.', style: T.small),
                  ],
                ),
              ),
            ],
          ),
        )
      else ...[
        _BusCard(bus: bus),
        _TodayTrip(busId: bus.id, date: isoDay(now)),
      ],
    ];
    final side = <Widget>[
      SectionHeader('My shift', icon: Icons.badge_outlined, action: 'Attendance', onAction: () => context.push(RoutePaths.attendance)),
      _CheckInCard(month: isoMonth(now)),
      if (bus != null) ...[
        const SectionHeader('Bus helper', icon: Icons.support_agent_rounded),
        _HelperCard(helper: ctx.partner),
      ],
      SizedBox(height: 20.h),
      const _QuickActions(),
    ];
    return AppTabBody(
      onRefresh: () async => context.read<CrewBloc>().add(const RefreshData()),
      side: side,
      children: today,
    );
  }
}

/// "Good morning, Rajesh", the date and the driver's id.
class _Greeting extends StatelessWidget {
  const _Greeting({required this.ctx, required this.now});
  final CrewContext ctx;
  final DateTime now;

  String _hello() => now.hour < 12 ? 'Good morning' : (now.hour < 17 ? 'Good afternoon' : 'Good evening');

  @override
  Widget build(BuildContext context) {
    final first = ctx.me.name.split(' ').first;
    return Semantics(
      header: true,
      child: Padding(
        padding: EdgeInsets.symmetric(vertical: 4.h, horizontal: 2.w),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${_hello()}, $first', style: T.h1, maxLines: 1, overflow: TextOverflow.ellipsis),
            SizedBox(height: 2.h),
            Text(
              [DateFormat('EEEE, d MMM').format(now), ctx.me.role.label, if (ctx.me.empId.isNotEmpty) '#${ctx.me.empId}'].join(' • '),
              style: T.small,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
    );
  }
}

/// Bus hero: number, registration, model and route, then students, stops and free seats.
class _BusCard extends StatelessWidget {
  const _BusCard({required this.bus});
  final Bus bus;

  @override
  Widget build(BuildContext context) => AppCard(
    radius: R.xl,
    color: C.panel,
    border: C.panelBorder,
    padding: EdgeInsets.all(14.r),
    onTap: () => context.go(RoutePaths.trips),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            const IconTile(Icons.directions_bus_rounded, size: 52),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('MY BUS', style: T.caps.copyWith(fontSize: 10.sp)),
                  Row(
                    children: [
                      Text(bus.label, style: T.h1),
                      SizedBox(width: 8.w),
                      if (bus.regNo.isNotEmpty) Flexible(child: Pill(bus.regNo, tone: Tone.neutral)),
                    ],
                  ),
                  Text(
                    [bus.routeName, if (bus.endPoint.isNotEmpty && bus.endPoint != bus.routeName) bus.endPoint].where((e) => e.isNotEmpty).join(' • '),
                    style: T.small,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
        SizedBox(height: 12.h),
        Row(
          children: [
            Expanded(child: InfoCell('Students', '${bus.studentCount}', icon: Icons.groups_rounded)),
            SizedBox(width: 8.w),
            Expanded(child: InfoCell('Stops', '${bus.stops.length}', icon: Icons.place_rounded)),
            SizedBox(width: 8.w),
            Expanded(child: InfoCell('Free seats', '${bus.availableSeats}/${bus.capacity}', icon: Icons.event_seat_rounded)),
          ],
        ),
        if (bus.status != 'Active') ...[
          SizedBox(height: 10.h),
          Align(alignment: Alignment.centerLeft, child: Pill('Bus ${bus.status.toLowerCase()}', tone: Tone.warning, icon: Icons.build_rounded)),
        ],
      ],
    ),
  );
}

/// Live location sharing (during a live trip), then the live or next trip with its primary action.
class _TodayTrip extends StatelessWidget {
  const _TodayTrip({required this.busId, required this.date});
  final String busId, date;

  @override
  Widget build(BuildContext context) => DataView<DayTripsBloc, List<Trip>>(
    create: () => getIt<DayTripsBloc>(),
    dataKey: '$busId|$date',
    nested: true,
    builder: (context, trips) {
      final live = trips.where((t) => t.isActive).firstOrNull;
      final next = live ?? trips.where((t) => t.isScheduled).firstOrNull;
      return Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SectionHeader(
            live != null ? 'Live trip' : 'Next trip',
            icon: live != null ? Icons.sensors_rounded : Icons.route_rounded,
            action: 'All trips',
            onAction: () => context.go(RoutePaths.trips),
          ),
          // today's live trip shares the phone's location with parents (contract 14.10)
          if (live != null) LiveShareCard(trip: live),
          if (next == null)
            AppCard(
              radius: R.xl,
              padding: EdgeInsets.all(14.r),
              child: Row(
                children: [
                  const IconTile(Icons.task_alt_rounded, tone: Tone.success, size: 44),
                  SizedBox(width: 12.w),
                  Expanded(child: Text("Both of today's trips are done. See you tomorrow!", style: T.bodyStrong)),
                ],
              ),
            )
          else
            TripCard(trip: next, onTap: () => context.push(RoutePaths.trip(next.id)), featured: true),
        ],
      );
    },
  );
}

/// Shift check-in / check-out (contract 14.5).
class _CheckInCard extends StatelessWidget {
  const _CheckInCard({required this.month});
  final String month;

  @override
  Widget build(BuildContext context) => BlocProvider<CrewAttendanceBloc>(
    key: ValueKey('home-att-$month'),
    create: (_) => getIt<CrewAttendanceBloc>()..add(LoadData(month)),
    child: BlocProvider<PunchBloc>(
      create: (_) => getIt<PunchBloc>(),
      child: BlocListener<PunchBloc, PunchState>(
        listener: (context, s) {
          final msg = s.error ?? s.done;
          if (msg != null) {
            ScaffoldMessenger.of(context)
              ..hideCurrentSnackBar()
              ..showSnackBar(SnackBar(behavior: SnackBarBehavior.floating, backgroundColor: s.error != null ? C.danger : C.ink, content: Text(msg)));
          }
        },
        child: BlocBuilder<CrewAttendanceBloc, DataState<CrewAttendance>>(
          builder: (context, state) {
            final today = state.data?.today;
            final busy = context.watch<PunchBloc>().state.busy;
            final (icon, tone, title, caption) = today == null
                ? (Icons.login_rounded, Tone.warning, 'Not checked in', 'Check in by ${clock24(state.data?.checkInBy)} to be on time')
                : today.punchedOut
                ? (Icons.task_alt_rounded, Tone.success, 'Shift complete', 'In ${clock24(today.inTime)} • Out ${clock24(today.outTime)}${today.earlyOut ? ' • Left early' : ''}')
                : (Icons.badge_rounded, Tone.success, 'On duty since ${clock24(today.inTime)}', today.status == 'Late' ? 'Marked late today' : 'Marked present');
            return AppCard(
              radius: R.xl,
              padding: EdgeInsets.all(14.r),
              onTap: () => context.push(RoutePaths.attendance),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      IconTile(icon, tone: tone, size: 44),
                      SizedBox(width: 12.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(title, style: T.bodyStrong),
                            Text(caption, style: T.small),
                          ],
                        ),
                      ),
                      if (today?.punchedOut ?? false) Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
                    ],
                  ),
                  if (today == null) ...[
                    SizedBox(height: 12.h),
                    AppButton('Check in', icon: Icons.login_rounded, busy: busy, onPressed: () => context.read<PunchBloc>().add(const PunchIn())),
                  ] else if (!today.punchedOut) ...[
                    SizedBox(height: 12.h),
                    AppButton('Check out', icon: Icons.logout_rounded, kind: BtnKind.outline, busy: busy, onPressed: () => context.read<PunchBloc>().add(const PunchOut())),
                  ],
                ],
              ),
            );
          },
        ),
      ),
    ),
  );
}

/// The bus helper riding with the driver (`tr_buses.attendant`): name and a Call button.
class _HelperCard extends StatelessWidget {
  const _HelperCard({required this.helper});
  final CrewMember? helper;

  @override
  Widget build(BuildContext context) {
    final h = helper;
    return AppCard(
      radius: R.xl,
      padding: EdgeInsets.all(14.r),
      child: Row(
        children: [
          if (h == null)
            const IconTile(Icons.person_off_outlined, tone: Tone.neutral, size: 44)
          else
            Avatar(h.name, size: 44, tone: Tone.purple),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(h?.name ?? 'No helper on this bus', style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                Text(
                  h == null ? 'Mark students yourself on the trip screen.' : '${h.role.label} • marks students on board',
                  style: T.small,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
          if (h != null) ...[SizedBox(width: 8.w), CallButton(phone: h.phone, name: h.name, label: 'Call')],
        ],
      ),
    );
  }
}

/// Four fixed-height shortcut cards (the parent home's quick actions).
class _QuickActions extends StatelessWidget {
  const _QuickActions();

  @override
  Widget build(BuildContext context) {
    final items = [
      (Icons.groups_outlined, 'Students', Tone.brand, () => context.go(RoutePaths.students)),
      (Icons.place_outlined, 'Route stops', Tone.success, () => context.push(RoutePaths.stops)),
      (Icons.event_busy_outlined, 'Apply leave', Tone.warning, () => context.push(RoutePaths.applyLeave)),
      (Icons.history_rounded, 'Trip history', Tone.purple, () => context.push(RoutePaths.tripHistory)),
    ];
    return Row(
      children: [
        for (final i in items)
          Expanded(
            child: Padding(
              padding: EdgeInsets.symmetric(horizontal: 4.w),
              child: Semantics(
                button: true,
                label: i.$2,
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
