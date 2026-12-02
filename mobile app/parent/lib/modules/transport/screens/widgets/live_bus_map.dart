import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import '../../../../design_system/design_system.dart';
import '../../../../di/injection.dart';
import '../../../../utils/services/link_launcher.dart';
import '../../models/transport_models.dart';
import 'trip_labels.dart';

/// OpenStreetMap with the bus's live position (`tr_live/{busId}`). The map follows the bus as it moves; without a live
/// fix (no trip running, or older than [BusLocation.staleAfter]) a card says when the location will appear.
class LiveBusMap extends StatefulWidget {
  const LiveBusMap({
    super.key,
    required this.busNo,
    required this.location,
    required this.now,
    this.loading = false,
    this.error,
  });
  final String busNo;
  final BusLocation? location;

  /// Clock of the last rebuild (the screen ticks it so "stale" is re-evaluated).
  final DateTime now;
  final bool loading;
  final String? error;

  /// OSM tile server (tile usage policy: identify the app, show the attribution).
  static const tileUrl = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
  static const userAgentPackageName = 'tatos.tech.parent_app';
  static const attribution = '© OpenStreetMap contributors';
  static const copyrightUrl = 'https://www.openstreetmap.org/copyright';

  /// Before any fix: India, zoomed out.
  static const fallbackCenter = LatLng(22.5, 79);
  static const liveZoom = 16.0;

  @override
  State<LiveBusMap> createState() => _LiveBusMapState();
}

class _LiveBusMapState extends State<LiveBusMap> {
  final _map = MapController();
  bool _ready = false;

  LatLng? get _point {
    final l = widget.location;
    return l != null && l.hasPosition ? LatLng(l.lat!, l.lng!) : null;
  }

  bool get _live => widget.location?.isLive(widget.now) ?? false;

  @override
  void didUpdateWidget(LiveBusMap old) {
    super.didUpdateWidget(old);
    final p = _point;
    final was = old.location;
    final moved =
        p != null &&
        (was == null || was.lat != p.latitude || was.lng != p.longitude);
    if (moved) _recentre();
  }

  void _recentre() {
    final p = _point;
    if (p == null || !_ready) return;
    final zoom = _map.camera.zoom < 12 ? LiveBusMap.liveZoom : _map.camera.zoom;
    _map.move(p, zoom);
  }

  @override
  void dispose() {
    _map.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final p = _point;
    final live = _live;
    return Stack(
      children: [
        FlutterMap(
          mapController: _map,
          options: MapOptions(
            initialCenter: p ?? LiveBusMap.fallbackCenter,
            initialZoom: p == null ? 4 : LiveBusMap.liveZoom,
            minZoom: 3,
            maxZoom: 19,
            onMapReady: () {
              _ready = true;
              _recentre();
            },
            interactionOptions: const InteractionOptions(
              flags: InteractiveFlag.all & ~InteractiveFlag.rotate,
            ),
          ),
          children: [
            TileLayer(
              urlTemplate: LiveBusMap.tileUrl,
              userAgentPackageName: LiveBusMap.userAgentPackageName,
              maxNativeZoom: 19,
            ),
            if (p != null)
              MarkerLayer(
                markers: [
                  Marker(
                    point: p,
                    width: 46.r,
                    height: 46.r,
                    child: _BusMarker(
                      live: live,
                      heading: widget.location?.heading,
                      busNo: widget.busNo,
                    ),
                  ),
                ],
              ),
          ],
        ),
        Positioned(
          left: 10.w,
          top: 10.h,
          child: _Chip(
            key: const Key('live-map-status'),
            icon: live ? Icons.sensors_rounded : Icons.location_off_outlined,
            text: live ? 'Live • Bus #${widget.busNo}' : 'Not live',
            color: live ? C.emerald : C.slate,
          ),
        ),
        if (p != null && live)
          Positioned(
            right: 10.w,
            top: 10.h,
            child: Tooltip(
              message: 'Centre on the bus',
              child: Material(
                color: C.bg,
                shape: const CircleBorder(),
                elevation: 2,
                child: InkWell(
                  key: const Key('live-map-recentre'),
                  customBorder: const CircleBorder(),
                  onTap: _recentre,
                  child: SizedBox(
                    width: 40.r,
                    height: 40.r,
                    child: Icon(
                      Icons.my_location_rounded,
                      size: 20.r,
                      color: C.primary,
                    ),
                  ),
                ),
              ),
            ),
          ),
        if (!live) Positioned.fill(child: _Waiting(map: widget)),
        Positioned(
          right: 0,
          bottom: 0,
          child: GestureDetector(
            onTap: () => getIt<LinkLauncher>().open(LiveBusMap.copyrightUrl),
            child: Container(
              key: const Key('osm-attribution'),
              padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 3.h),
              color: C.bg.withValues(alpha: .85),
              child: Text(
                LiveBusMap.attribution,
                style: T.small.copyWith(fontSize: 10.sp, color: C.slateDark),
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Over the map when there is no live position.
class _Waiting extends StatelessWidget {
  const _Waiting({required this.map});
  final LiveBusMap map;

  @override
  Widget build(BuildContext context) {
    final l = map.location;
    final String? detail;
    if (map.loading) {
      detail = null;
    } else if (map.error != null) {
      detail = map.error;
    } else if (l != null && l.isStale(map.now) && l.at != null) {
      detail = 'No signal from the bus since ${agoLabel(l.at!, map.now)}.';
    } else if (l != null && !l.active && l.at != null) {
      detail = 'The last trip ended ${agoLabel(l.at!, map.now)}.';
    } else {
      detail = 'The bus crew share the location while a trip is running.';
    }
    return Container(
      color: C.bg.withValues(alpha: .55),
      alignment: Alignment.center,
      padding: EdgeInsets.all(20.r),
      child: Container(
        key: const Key('live-map-waiting'),
        padding: EdgeInsets.all(16.r),
        decoration: BoxDecoration(
          color: C.bg,
          borderRadius: BorderRadius.circular(R.lg),
          border: Border.all(color: C.border),
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (map.loading)
              SizedBox(
                width: 22.r,
                height: 22.r,
                child: const CircularProgressIndicator(strokeWidth: 2.4),
              )
            else
              Icon(Icons.directions_bus_outlined, size: 26.r, color: C.primary),
            SizedBox(height: 8.h),
            Text(
              map.loading ? 'Looking for the bus…' : liveWaitingTitle,
              textAlign: TextAlign.center,
              style: T.bodyStrong.copyWith(color: C.onSurface),
            ),
            if (detail != null) ...[
              SizedBox(height: 4.h),
              Text(detail, textAlign: TextAlign.center, style: T.small),
            ],
          ],
        ),
      ),
    );
  }
}

class _BusMarker extends StatelessWidget {
  const _BusMarker({
    required this.live,
    required this.heading,
    required this.busNo,
  });
  final bool live;
  final double? heading;
  final String busNo;

  @override
  Widget build(BuildContext context) => Semantics(
    label: 'Bus $busNo',
    child: Stack(
      alignment: Alignment.center,
      children: [
        if (heading != null && live)
          Transform.rotate(
            angle: heading! * math.pi / 180,
            child: Align(
              alignment: Alignment.topCenter,
              child: Icon(
                Icons.navigation_rounded,
                size: 16.r,
                color: C.primary,
              ),
            ),
          ),
        Container(
          width: 32.r,
          height: 32.r,
          decoration: BoxDecoration(
            color: live ? C.primary : C.slate,
            shape: BoxShape.circle,
            border: Border.all(color: Colors.white, width: 3.r),
            boxShadow: const [
              BoxShadow(
                color: C.cardShadow,
                blurRadius: 6,
                offset: Offset(0, 2),
              ),
            ],
          ),
          child: Icon(
            Icons.directions_bus_rounded,
            size: 16.r,
            color: Colors.white,
          ),
        ),
      ],
    ),
  );
}

class _Chip extends StatelessWidget {
  const _Chip({
    super.key,
    required this.icon,
    required this.text,
    required this.color,
  });
  final IconData icon;
  final String text;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.pill),
      border: Border.all(color: C.border),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14.r, color: color),
        SizedBox(width: 5.w),
        Text(text, style: T.smallStrong.copyWith(color: color)),
      ],
    ),
  );
}
