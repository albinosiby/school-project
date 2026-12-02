import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/firebase/crew_session.dart' show isoDay;
import '../../shared/widgets/crew_widgets.dart';
import '../bloc/trips_bloc.dart';
import '../models/trip_models.dart';
import 'widgets/trip_card.dart';

/// Figma 2. Trips: today's pickup and drop with their state, the route's stops and a link to history.
class TripsScreen extends StatelessWidget {
  const TripsScreen({super.key});

  @override
  Widget build(BuildContext context) => DriverTabPage(
    header: const DriverTabHeader(title: 'Trips'),
    body: CrewContextView(
      builder: (context, ctx) {
        final bus = ctx.bus!;
        final date = isoDay(DateTime.now());
        return DataView<DayTripsBloc, List<Trip>>(
          create: () => getIt<DayTripsBloc>(),
          dataKey: '${bus.id}|$date',
          builder: (context, trips) {
            final today = <Widget>[
              Padding(
                padding: EdgeInsets.symmetric(horizontal: 2.w, vertical: 4.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text("Today's trips", style: T.h1),
                    Text('${bus.label} • ${bus.routeName} • ${bus.stops.length} stops', style: T.small),
                  ],
                ),
              ),
              SizedBox(height: 12.h),
              for (final t in trips) ...[
                TripCard(trip: t, onTap: () => context.push(RoutePaths.trip(t.id)), featured: !t.isCompleted),
                SizedBox(height: 12.h),
              ],
              if (trips.isEmpty)
                const AppEmptyState('No trips today', hint: 'Trips appear when the app opens on a school day.', icon: Icons.event_busy_rounded),
              AppCard(
                radius: R.xl,
                padding: EdgeInsets.all(14.r),
                onTap: () => context.push(RoutePaths.tripHistory),
                child: Row(
                  children: [
                    const IconTile(Icons.history_rounded, tone: Tone.purple, size: 44),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text('Trip history', style: T.bodyStrong),
                          Text('Past trips with boarding and absence counts', style: T.small),
                        ],
                      ),
                    ),
                    Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
                  ],
                ),
              ),
            ];
            final stops = <Widget>[
              SectionHeader('Route stops', icon: Icons.place_outlined, action: 'View all', onAction: () => context.push(RoutePaths.stops)),
              AppCard(
                radius: R.xl,
                padding: EdgeInsets.symmetric(vertical: 6.h),
                child: Column(
                  children: [
                    for (final (i, s) in bus.stops.indexed) ...[
                      if (i > 0) const Divider(height: 1, color: C.border, indent: 16, endIndent: 16),
                      ListTile(
                        leading: CircleAvatar(
                          radius: 15.r,
                          backgroundColor: C.primarySoft,
                          child: Text('${i + 1}', style: T.smallStrong.copyWith(color: C.primary)),
                        ),
                        title: Text(s.name, style: T.bodyStrong),
                        subtitle: s.landmark.isEmpty ? null : Text(s.landmark, style: T.small),
                      ),
                    ],
                    if (bus.stops.isEmpty) Padding(padding: EdgeInsets.all(14.r), child: Text('No stops on this route yet.', style: T.body)),
                  ],
                ),
              ),
            ];
            return AppTabBody(side: stops, children: today);
          },
        );
      },
    ),
  );
}
