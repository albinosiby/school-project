import 'dart:async';
import 'package:flutter/foundation.dart';
import 'package:geolocator/geolocator.dart';
import '../../modules/live_location/models/live_location_models.dart';

/// The phone's GPS for the live bus location (contract 14.10). Foreground only: positions arrive while the app is open.
abstract class ILocationService {
  /// Permission and GPS state without prompting.
  Future<LocationAccess> check();

  /// Shows the system permission prompt (after the app has explained why).
  Future<LocationAccess> request();

  /// Position updates while listened to.
  Stream<LiveFix> watch();

  /// App settings (permission denied for good) or the location settings (GPS off).
  Future<void> openSettings(LocationAccess why);
}

/// `geolocator`: on Android a fix every 5 s (the live writer keeps about one per 12 s, or one per ~30 m); on iOS
/// navigation-grade updates that do not pause while the bus waits at a stop.
class GeolocatorLocationService implements ILocationService {
  static LocationAccess _of(LocationPermission p) => switch (p) {
    LocationPermission.always || LocationPermission.whileInUse => LocationAccess.granted,
    LocationPermission.deniedForever => LocationAccess.deniedForever,
    _ => LocationAccess.denied,
  };

  @override
  Future<LocationAccess> check() async {
    if (!await Geolocator.isLocationServiceEnabled()) return LocationAccess.serviceOff;
    return _of(await Geolocator.checkPermission());
  }

  @override
  Future<LocationAccess> request() async {
    if (!await Geolocator.isLocationServiceEnabled()) return LocationAccess.serviceOff;
    return _of(await Geolocator.requestPermission());
  }

  LocationSettings get _settings => switch (defaultTargetPlatform) {
    TargetPlatform.android => AndroidSettings(accuracy: LocationAccuracy.high, distanceFilter: 0, intervalDuration: const Duration(seconds: 5)),
    TargetPlatform.iOS => AppleSettings(
      accuracy: LocationAccuracy.bestForNavigation,
      activityType: ActivityType.automotiveNavigation,
      distanceFilter: 10,
      pauseLocationUpdatesAutomatically: false,
    ),
    _ => const LocationSettings(accuracy: LocationAccuracy.high, distanceFilter: 10),
  };

  @override
  Stream<LiveFix> watch() => Geolocator.getPositionStream(locationSettings: _settings).map(
    (p) => LiveFix(
      lat: p.latitude,
      lng: p.longitude,
      heading: p.heading < 0 ? null : p.heading,
      speed: p.speed < 0 ? null : p.speed,
      accuracy: p.accuracy <= 0 ? null : p.accuracy,
      at: p.timestamp,
    ),
  );

  @override
  Future<void> openSettings(LocationAccess why) async {
    if (why == LocationAccess.serviceOff) {
      await Geolocator.openLocationSettings();
    } else {
      await Geolocator.openAppSettings();
    }
  }
}

/// Demo backend: permission granted and one fix at the demo bus's start (no timers, no plugin).
class DemoLocationService implements ILocationService {
  DemoLocationService({this.access = LocationAccess.granted, DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  LocationAccess access;
  final DateTime Function() _clock;

  /// What [request] grants (tests simulate the user's answer).
  LocationAccess onRequest = LocationAccess.granted;
  final List<LocationAccess> openedSettings = [];

  @override
  Future<LocationAccess> check() async => access;

  @override
  Future<LocationAccess> request() async => access = onRequest;

  @override
  Stream<LiveFix> watch() => Stream.value(LiveFix(lat: 28.5672, lng: 77.2436, heading: 320, speed: 6, accuracy: 8, at: _clock()));

  @override
  Future<void> openSettings(LocationAccess why) async => openedSettings.add(why);
}
