import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../family/models/family_models.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/track_live_bloc.dart';
import '../models/transport_models.dart';
import 'widgets/contact_tile.dart';
import 'widgets/live_bus_map.dart';
import 'widgets/stop_timeline.dart';
import 'widgets/trip_labels.dart';

/// Track Live: the bus on an OpenStreetMap map from its live GPS (`tr_live/{busId}`, contract 14.10), when it was last
/// updated, today's trip status, the bus details, and the driver and helper (attendant) with Call buttons.
class TrackLiveScreen extends StatelessWidget {
  const TrackLiveScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
    title: 'Track Live',
    subtitle: 'School bus location and crew',
    body: ChildDataView<TrackLiveBloc, BusTrip>(
      create: () => getIt<TrackLiveBloc>(),
      refreshable: false,
      isEmpty: (trip) => !trip.onBus,
      emptyTitle: 'Not on a school bus',
      emptyHint:
          'Track Live shows the school bus your child rides. Ask the school office if your child should have a bus stop.',
      emptyIcon: Icons.directions_bus_outlined,
      builder: (context, trip, child) => BlocProvider<BusLiveBloc>(
        key: ValueKey('bus-live-${trip.busId}'),
        create: (_) => getIt<BusLiveBloc>()..add(WatchBusLive(trip.busId)),
        child: _TrackBody(trip: trip, child: child),
      ),
    ),
  );
}

class _TrackBody extends StatefulWidget {
  const _TrackBody({required this.trip, required this.child});
  final BusTrip trip;
  final Child child;

  /// How often "Last updated X ago" and the stale check refresh.
  static Duration tick = const Duration(seconds: 10);

  @override
  State<_TrackBody> createState() => _TrackBodyState();
}

class _TrackBodyState extends State<_TrackBody> {
  late DateTime _now = DateTime.now();
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(
      _TrackBody.tick,
      (_) => setState(() => _now = DateTime.now()),
    );
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final trip = widget.trip;
    return BlocConsumer<BusLiveBloc, BusLiveState>(
      // a new fix re-reads the clock so its age is right at once
      listener: (_, _) => _now = DateTime.now(),
      builder: (context, live) => ListView(
        padding: EdgeInsets.only(bottom: 24.h),
        children: [
          Container(
            height: 300.h,
            margin: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 0),
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(R.xl),
              border: Border.all(color: C.border),
            ),
            child: LiveBusMap(
              busNo: trip.busNo,
              location: live.location,
              now: _now,
              loading: live.loading,
              error: live.error,
            ),
          ),
          Padding(
            padding: EdgeInsets.fromLTRB(S.page, 8.h, S.page, 0),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _UpdatedLine(location: live.location, now: _now),
                const _Label('Today'),
                _TripStatusCard(trip: trip, child: widget.child),
                const _Label('Bus details'),
                _BusDetailsCard(trip: trip),
                const _Label('Driver and helper'),
                _Card(
                  key: const Key('track-driver'),
                  padding: EdgeInsets.all(14.w),
                  child: ContactTile(
                    contact: trip.driver,
                    detail: _phoneLine(trip.driver, 'Driver'),
                    onCall: () => confirmCall(context, trip.driver),
                  ),
                ),
                SizedBox(height: 10.h),
                _Card(
                  key: const Key('track-helper'),
                  padding: EdgeInsets.all(14.w),
                  child: ContactTile(
                    contact: trip.attendant,
                    detail: _phoneLine(trip.attendant, 'Helper'),
                    onCall: () => confirmCall(context, trip.attendant),
                  ),
                ),
                const _Label('Route stops'),
                _Card(child: StopTimeline(trip: trip)),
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
      ),
    );
  }

  static String _phoneLine(BusContact c, String role) =>
      c.phone.isEmpty ? '$role • No phone on record' : '$role • ${c.phone}';
}

/// "Last updated 20 s ago" under the map (with speed while live).
class _UpdatedLine extends StatelessWidget {
  const _UpdatedLine({required this.location, required this.now});
  final BusLocation? location;
  final DateTime now;

  @override
  Widget build(BuildContext context) {
    final l = location;
    final at = l?.at;
    final live = l?.isLive(now) ?? false;
    final kmh = l?.speedKmh;
    final text = at == null
        ? 'No location shared yet'
        : [
            'Last updated ${agoLabel(at, now)}',
            if (live && kmh != null) '$kmh km/h',
            if (l != null && !live) l.active ? 'Signal lost' : 'Trip ended',
          ].join(' • ');
    return Row(
      children: [
        Icon(
          live ? Icons.sensors_rounded : Icons.schedule_rounded,
          size: 14.r,
          color: live ? C.emerald : C.slate,
        ),
        SizedBox(width: 6.w),
        Expanded(
          child: Text(
            text,
            key: const Key('live-updated'),
            style: T.small.copyWith(color: live ? C.emerald : C.slate),
          ),
        ),
      ],
    );
  }
}

/// Today's pickup and drop trips (`par_transport.today`) and the child's mark on each.
class _TripStatusCard extends StatelessWidget {
  const _TripStatusCard({required this.trip, required this.child});
  final BusTrip trip;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final (pill, pillTone, pillIcon) = trip.childPill;
    final days = trip.days;
    return _Card(
      key: const Key('track-trip-status'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Avatar(child.name, size: 40),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      child.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.bodyStrong.copyWith(color: C.onSurface),
                    ),
                    Text(
                      trip.childLine,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.small,
                    ),
                  ],
                ),
              ),
              Pill(pill, tone: pillTone, icon: pillIcon),
            ],
          ),
          for (final d in days) ...[
            Divider(height: 22.h, color: C.border),
            Row(
              key: ValueKey('trip-day-${d.kind.name}'),
              children: [
                IconTile(
                  d.kind == TripKind.pickup
                      ? Icons.wb_sunny_outlined
                      : Icons.wb_twilight_rounded,
                  size: 34,
                ),
                SizedBox(width: 10.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(d.title, style: T.bodyStrong),
                      if (d.detail.isNotEmpty)
                        Text(
                          d.detail,
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: T.small,
                        ),
                    ],
                  ),
                ),
                Pill(
                  d.statusPill.$1,
                  tone: d.statusPill.$2,
                  dot: d.status == TripStatus.active,
                ),
              ],
            ),
          ],
          if (trip.statusOnly) ...[
            SizedBox(height: 10.h),
            Text(
              tripStatusCaption,
              key: const Key('track-status-caption'),
              style: T.small.copyWith(fontSize: 11.sp),
            ),
          ],
        ],
      ),
    );
  }
}

class _BusDetailsCard extends StatelessWidget {
  const _BusDetailsCard({required this.trip});
  final BusTrip trip;

  @override
  Widget build(BuildContext context) {
    final rows = <(String, String)>[
      ('Bus', 'Bus #${trip.busNo}'),
      if (trip.vehicleNo.isNotEmpty) ('Reg no', trip.vehicleNo),
      if (trip.safety.isNotEmpty) ('Model', trip.safety),
      if (trip.route.isNotEmpty) ('Route', 'Route ${trip.route}'),
      ("Your child's stop", trip.dropStop.name),
    ];
    return _Card(
      key: const Key('track-bus-details'),
      child: Column(
        children: [
          for (var i = 0; i < rows.length; i++)
            Padding(
              padding: EdgeInsets.only(top: i == 0 ? 0 : 10.h),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  SizedBox(
                    width: 120.w,
                    child: Text(rows[i].$1, style: T.small),
                  ),
                  Expanded(
                    child: Text(
                      rows[i].$2,
                      textAlign: TextAlign.right,
                      style: T.bodyStrong.copyWith(color: C.onSurface),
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

/// Caps label between the cards.
class _Label extends StatelessWidget {
  const _Label(this.text);
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 18.h, 2.w, 8.h),
    child: Text(text.toUpperCase(), style: T.capsMuted),
  );
}

/// White card with a hairline border.
class _Card extends StatelessWidget {
  const _Card({super.key, required this.child, this.padding});
  final Widget child;
  final EdgeInsetsGeometry? padding;

  @override
  Widget build(BuildContext context) => Container(
    padding: padding ?? EdgeInsets.all(16.r),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.xl),
      border: Border.all(color: C.border),
    ),
    child: child,
  );
}
