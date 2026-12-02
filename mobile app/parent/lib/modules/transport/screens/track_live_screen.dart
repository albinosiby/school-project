import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../family/models/family_models.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/track_live_bloc.dart';
import '../models/transport_models.dart';
import 'widgets/bus_map.dart';
import 'widgets/contact_tile.dart';
import 'widgets/stop_timeline.dart';
import 'widgets/trip_labels.dart';

/// Figma "1.1 Track Live": simulated live map, ETA, child on board, route milestones, driver and
/// attendant contacts, notify-me toggles. The position updates as the repository feed advances.
class TrackLiveScreen extends StatelessWidget {
  const TrackLiveScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Track Live',
    subtitle: 'School bus location and stops',
    body: ChildDataView<TrackLiveBloc, BusTrip>(
      create: () => getIt<TrackLiveBloc>(),
      refreshable: false,
      isEmpty: (trip) => !trip.onBus,
      emptyTitle: 'Not on a school bus',
      emptyHint:
          'Track Live shows the school bus your child rides. Ask the school office if your child should have a bus stop.',
      emptyIcon: Icons.directions_bus_outlined,
      builder: (context, trip, child) => _TrackBody(trip: trip, child: child),
    ),
  );
}

class _TrackBody extends StatefulWidget {
  const _TrackBody({required this.trip, required this.child});
  final BusTrip trip;
  final Child child;

  @override
  State<_TrackBody> createState() => _TrackBodyState();
}

class _TrackBodyState extends State<_TrackBody> {
  bool _satellite = false;

  @override
  Widget build(BuildContext context) {
    final trip = widget.trip;
    final child = widget.child;
    final (pill, pillTone, pillIcon) = trip.childPill;
    return ListView(
      padding: EdgeInsets.only(bottom: 24.h),
      children: [
        Container(
          height: 320.h,
          margin: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 0),
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(R.xl),
            border: Border.all(color: C.border),
          ),
          child: BusMap(
            trip: trip,
            satellite: _satellite,
            onRecenter: () => AppDialogs.showSnackBar(
              context,
              message: 'Centred on Bus #${trip.busNo}',
            ),
            onLayers: () {
              setState(() => _satellite = !_satellite);
              AppDialogs.showSnackBar(
                context,
                message: _satellite ? 'Satellite view' : 'Street view',
              );
            },
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 0),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              _EtaCard(trip: trip),
              if (trip.statusOnly) ...[
                SizedBox(height: 6.h),
                Row(
                  key: const Key('track-status-caption'),
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Icon(
                      Icons.info_outline_rounded,
                      size: 14.r,
                      color: C.onSurfaceVariant,
                    ),
                    SizedBox(width: 6.w),
                    Expanded(
                      child: Text(
                        tripStatusCaption,
                        style: T.small.copyWith(
                          color: C.onSurfaceVariant,
                          fontSize: 11.sp,
                        ),
                      ),
                    ),
                  ],
                ),
              ],
              const _Label('On board'),
              _Card(
                padding: EdgeInsets.all(14.w),
                child: Row(
                  children: [
                    Avatar(child.name, size: 44),
                    SizedBox(width: 12.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text.rich(
                            TextSpan(
                              text: child.name,
                              style: T.bodyStrong.copyWith(color: C.onSurface),
                              children: [
                                TextSpan(
                                  text: '  ${child.className}',
                                  style: T.small,
                                ),
                              ],
                            ),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          Text(
                            trip.childLine,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: T.small.copyWith(color: C.onSurfaceVariant),
                          ),
                        ],
                      ),
                    ),
                    Pill(pill, tone: pillTone, icon: pillIcon),
                  ],
                ),
              ),
              _Card(
                margin: EdgeInsets.only(top: 12.h),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const IconTile(Icons.route_rounded, size: 36),
                        SizedBox(width: 10.w),
                        Expanded(child: Text('Route Milestones', style: T.h3)),
                        Text(
                          '${trip.stops.length} Key Stops',
                          style: T.small.copyWith(color: C.onSurfaceVariant),
                        ),
                      ],
                    ),
                    SizedBox(height: 14.h),
                    StopTimeline(trip: trip),
                  ],
                ),
              ),
              const _Label('Bus crew'),
              _Card(
                padding: EdgeInsets.all(14.w),
                child: Column(
                  children: [
                    ContactTile(
                      contact: trip.driver,
                      detail: [
                        trip.vehicleNo,
                        trip.safety,
                      ].where((s) => s.isNotEmpty).join(' • '),
                      onCall: () => confirmCall(context, trip.driver),
                    ),
                    Divider(height: 24.h, color: C.border),
                    ContactTile(
                      contact: trip.attendant,
                      detail: trip.statusOnly
                          ? trip.attendant.role
                          : '${trip.attendant.role} • On board',
                      onCall: () => confirmCall(context, trip.attendant),
                    ),
                  ],
                ),
              ),
              const _Label('Notify me'),
              for (final a in BusAlert.values)
                AppToggleRow(
                  key: ValueKey('bus-alert-${a.name}'),
                  title: a.title,
                  subtitle: a.subtitle,
                  value: trip.alertOn(a),
                  margin: EdgeInsets.only(bottom: 8.h),
                  onChanged: (v) {
                    context.read<TrackLiveBloc>().add(ToggleBusAlert(a, v));
                    AppDialogs.showSnackBar(
                      context,
                      message: '${a.title} ${v ? 'on' : 'off'}',
                    );
                  },
                ),
            ],
          ),
        ),
      ],
    );
  }
}

class _EtaCard extends StatelessWidget {
  const _EtaCard({required this.trip});
  final BusTrip trip;

  @override
  Widget build(BuildContext context) {
    final inTransit = trip.phase == TripPhase.inTransit;
    final (head, tail) = trip.headline;
    return Container(
      padding: EdgeInsets.all(18.r),
      decoration: BoxDecoration(
        color: C.panel,
        borderRadius: BorderRadius.circular(R.xxl),
        border: Border.all(color: C.panelBorder),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: Pill(trip.statusPill, tone: Tone.brand, dot: true),
                ),
              ),
              SizedBox(width: 8.w),
              Container(
                padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 5.h),
                decoration: BoxDecoration(
                  color: C.bg,
                  borderRadius: BorderRadius.circular(R.pill),
                  border: Border.all(color: C.panelBorder),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      Icons.directions_bus_rounded,
                      size: 14.r,
                      color: C.primary,
                    ),
                    SizedBox(width: 4.w),
                    Text('Bus #${trip.busNo}', style: T.smallStrong),
                  ],
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          Row(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text.rich(
                      key: const Key('track-eta'),
                      TextSpan(
                        text: head,
                        style: T.title.copyWith(
                          color: C.primary,
                          fontSize: 30.sp,
                        ),
                        children: [
                          if (tail != null)
                            TextSpan(
                              text: tail,
                              style: T.body.copyWith(color: C.onSurfaceVariant),
                            ),
                        ],
                      ),
                    ),
                    SizedBox(height: 4.h),
                    Text(
                      trip.headlineDetail,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: T.small.copyWith(color: C.onSurface),
                    ),
                  ],
                ),
              ),
              SizedBox(width: 12.w),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  if (trip.hasDistance)
                    Text(
                      '${trip.kmToDrop.toStringAsFixed(1)} km',
                      style: T.h2.copyWith(color: C.onSurface),
                    ),
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Icon(
                        trip.statusOnly
                            ? Icons.fact_check_outlined
                            : Icons.traffic_outlined,
                        size: 13.r,
                        color: C.emerald,
                      ),
                      SizedBox(width: 3.w),
                      Text(
                        trip.statusOnly
                            ? 'Crew updates'
                            : (inTransit ? trip.traffic : 'Trip on schedule'),
                        style: T.small.copyWith(color: C.emerald),
                      ),
                    ],
                  ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Caps label between the cards (teacher section labels).
class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 18.h, 2.w, 8.h),
    child: Text(text.toUpperCase(), style: T.capsMuted),
  );
}

/// White card with a hairline border (teacher AppCard look).
class _Card extends StatelessWidget {
  const _Card({required this.child, this.padding, this.margin});
  final Widget child;
  final EdgeInsetsGeometry? padding, margin;

  @override
  Widget build(BuildContext context) => Container(
    margin: margin,
    padding: padding ?? EdgeInsets.all(16.r),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.xl),
      border: Border.all(color: C.border),
    ),
    child: child,
  );
}
