import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../shared/widgets/crew_widgets.dart';
import '../../../trips/models/trip_models.dart';
import '../../bloc/live_share_bloc.dart';
import '../../models/live_location_models.dart';

/// "Sharing live location" on the active trip screen, or why it is not shared (permission, GPS off) with the fix.
/// Showing an active trip of today starts the app-wide [LiveShareBloc]; sharing continues if the crew leave this screen.
class LiveShareCard extends StatefulWidget {
  const LiveShareCard({super.key, required this.trip});
  final Trip trip;

  @override
  State<LiveShareCard> createState() => _LiveShareCardState();
}

class _LiveShareCardState extends State<LiveShareCard> {
  late final LiveShareBloc _bloc = getIt<LiveShareBloc>();

  @override
  void initState() {
    super.initState();
    _sync();
  }

  @override
  void didUpdateWidget(LiveShareCard old) {
    super.didUpdateWidget(old);
    if (old.trip.id != widget.trip.id || old.trip.status != widget.trip.status) _sync();
  }

  void _sync() {
    if (widget.trip.isActive) _bloc.add(LiveShareTrip(widget.trip));
  }

  @override
  Widget build(BuildContext context) => BlocBuilder<LiveShareBloc, LiveShareState>(
    bloc: _bloc,
    builder: (context, s) {
      if (!widget.trip.isActive || s.tripId != widget.trip.id || s.status == LiveShareStatus.off) return const SizedBox.shrink();
      final (icon, tone, title, body, action) = switch (s.status) {
        LiveShareStatus.sharing => (
          Icons.sensors_rounded,
          Tone.success,
          'Sharing live location',
          'Parents see the bus on the map. Updated ${clock(s.lastSentAt)}. Keep the app open during the trip.',
          null,
        ),
        LiveShareStatus.starting => (Icons.gps_not_fixed_rounded, Tone.brand, 'Starting live location…', 'Waiting for the GPS.', null),
        LiveShareStatus.needsPermission => (
          Icons.location_on_outlined,
          Tone.brand,
          'Share the bus location with parents',
          'Parents see where the bus is on a map while this trip runs. The location is shared only during active trips and stops when the trip ends.',
          ('Allow location', const LiveShareAllow() as LiveShareEvent),
        ),
        LiveShareStatus.denied => (
          Icons.location_disabled_rounded,
          Tone.warning,
          'Location permission denied',
          'Parents cannot see the bus on the map. Allow location to share it during this trip.',
          ('Try again', const LiveShareAllow() as LiveShareEvent),
        ),
        LiveShareStatus.deniedForever => (
          Icons.location_disabled_rounded,
          Tone.warning,
          'Location permission denied',
          'Parents cannot see the bus on the map. Turn on location for this app in Settings.',
          ('Open settings', const LiveShareOpenSettings() as LiveShareEvent),
        ),
        LiveShareStatus.serviceOff => (
          Icons.location_off_rounded,
          Tone.warning,
          'Location (GPS) is off',
          'Turn on location so parents can see the bus during this trip.',
          ('Turn on location', const LiveShareOpenSettings() as LiveShareEvent),
        ),
        LiveShareStatus.error => (
          Icons.sync_problem_rounded,
          Tone.danger,
          'Live location problem',
          s.error ?? 'Could not share the bus location.',
          ('Retry', LiveShareTrip(widget.trip) as LiveShareEvent),
        ),
        LiveShareStatus.off => (Icons.location_off_rounded, Tone.neutral, '', '', null),
      };
      final fg = toneColors(tone).fg;
      return Padding(
        padding: EdgeInsets.only(bottom: 14.h),
        child: AppCard(
          radius: R.xl,
          key: const Key('live-share-card'),
          color: toneColors(tone).bg,
          border: fg.withValues(alpha: .25),
          padding: EdgeInsets.all(14.r),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(icon, size: 20.r, color: fg),
                  SizedBox(width: 10.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(title, style: T.bodyStrong.copyWith(color: fg)),
                        SizedBox(height: 2.h),
                        Text(body, style: T.small),
                      ],
                    ),
                  ),
                ],
              ),
              if (action != null) ...[
                SizedBox(height: 10.h),
                AppButton(action.$1, small: true, kind: BtnKind.soft, icon: icon, onPressed: () => _bloc.add(action.$2)),
              ],
            ],
          ),
        ),
      );
    },
  );
}
