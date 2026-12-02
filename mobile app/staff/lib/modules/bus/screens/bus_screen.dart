import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/clock.dart';
import '../../crew/bloc/crew_bloc.dart';
import '../../shared/widgets/crew_widgets.dart';
import '../../shell/screens/widgets/staff_tab_header.dart';
import '../../trips/bloc/trips_bloc.dart';
import '../../trips/models/trip_models.dart';
import '../../trips/screens/widgets/trip_card.dart';

/// Bus tab (bus helpers): the bus card, the driver with Call, today's pickup and drop trips and the route's stops.
class BusScreen extends StatelessWidget {
  const BusScreen({super.key});

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: C.surface,
    child: Column(children: [
      const StaffTabHeader(title: 'My bus', icon: Icons.directions_bus_rounded, subtitle: 'Trips, driver and route'),
      Expanded(
        child: CrewContextView(
          builder: (context, ctx) {
            final bus = ctx.bus!;
            final driver = ctx.partner;
            final busCard = <Widget>[
              AppSurfaceCard(
                hero: true,
                color: C.panel,
                borderColor: C.panelBorder,
                semanticLabel: '${bus.label}, ${bus.regNo}',
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    const IconTile(Icons.directions_bus_rounded, size: 48),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(bus.label, style: T.title),
                        Text([bus.regNo, if (bus.model.isNotEmpty) bus.model].where((e) => e.isNotEmpty).join(' · '), style: T.small),
                      ]),
                    ),
                    Pill(bus.status, tone: bus.status == 'Active' ? Tone.success : Tone.warning),
                  ]),
                  SizedBox(height: 12.h),
                  Row(children: [
                    Expanded(child: InfoCell('Route', bus.routeName.isEmpty ? '—' : bus.routeName, icon: Icons.route_rounded)),
                    SizedBox(width: 8.w),
                    Expanded(child: InfoCell('Students', '${bus.studentCount}', icon: Icons.groups_rounded)),
                    SizedBox(width: 8.w),
                    Expanded(child: InfoCell('Stops', '${bus.stops.length}', icon: Icons.place_rounded)),
                  ]),
                ]),
              ),
              SizedBox(height: 14.h),
              SectionHeader('Driver', icon: Icons.person_pin_rounded),
              SizedBox(height: 8.h),
              AppSurfaceCard(
                child: Row(children: [
                  Avatar(driver?.name ?? bus.driver ?? '?', size: 48, tone: Tone.purple),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(driver?.name ?? bus.driver ?? 'No driver allotted', style: T.bodyStrong),
                      Text(driver?.phone.isNotEmpty == true ? driver!.phone : 'Phone not on record', style: T.small),
                    ]),
                  ),
                  if (driver != null && driver.phone.isNotEmpty)
                    SizedBox(
                      width: 110.w,
                      child: AppButton('Call', key: const Key('call_driver'), icon: Icons.call_rounded, small: true, onPressed: () => callNumber(context, driver.phone, name: driver.name)),
                    ),
                ]),
              ),
              SizedBox(height: 16.h),
            ];
            final trips = <Widget>[
              SectionHeader("Today's trips", icon: Icons.route_outlined),
              SizedBox(height: 8.h),
              DataView<DayTripsBloc, List<Trip>>(
                create: () => getIt<DayTripsBloc>(),
                dataKey: '${bus.id}|${isoDay(Clock.now())}',
                nested: true,
                builder: (context, list) => Column(children: [
                  if (list.isEmpty)
                    const AppEmptyState('No trips today', hint: 'Trips are created when a crew member of the bus opens the app on a school day.', icon: Icons.event_busy_rounded),
                  for (final t in list) ...[
                    TripCard(trip: t, onTap: () => context.push(RoutePaths.trip(t.id)), featured: !t.isCompleted),
                    SizedBox(height: 12.h),
                  ],
                ]),
              ),
              SectionHeader('Route stops', action: 'With students', onAction: () => context.push(RoutePaths.stops)),
              SizedBox(height: 8.h),
              AppSurfaceCard(
                padding: EdgeInsets.symmetric(vertical: 6.h),
                child: Column(children: [
                  for (final (i, s) in bus.stops.indexed)
                    ListTile(
                      dense: true,
                      leading: CircleAvatar(radius: 14.r, backgroundColor: C.primarySoft, child: Text('${i + 1}', style: T.smallStrong.copyWith(color: C.primary))),
                      title: Text(s.name, style: T.bodyStrong),
                      subtitle: s.landmark.isEmpty ? null : Text(s.landmark, style: T.small),
                    ),
                  if (bus.stops.isEmpty) Padding(padding: EdgeInsets.all(12.w), child: Text('No stops on this route yet.', style: T.body)),
                ]),
              ),
            ];
            return AppTabBody(
              onRefresh: () async {
                context.read<CrewBloc>().add(const RefreshData());
                await Future<void>.delayed(const Duration(milliseconds: 400));
              },
              side: trips,
              children: busCard,
            );
          },
        ),
      ),
    ]),
  );
}
