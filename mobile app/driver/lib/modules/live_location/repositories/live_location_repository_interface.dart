import '../../trips/models/trip_models.dart';
import '../models/live_location_models.dart';

/// Live bus location (`tr_live/{busId}`, contract 14.10).
abstract class ILiveLocationRepository {
  /// Replaces the bus's live doc with [fix] of the active [trip].
  Future<void> publish(Trip trip, LiveFix fix);

  /// Marks the bus not live (`active: false`); the last position stays.
  Future<void> stop(Trip trip);
}

/// The `tr_live/{busId}` doc for [fix] (optional numbers are left out when unknown; the rules refuse nulls).
Map<String, dynamic> livePayload(Trip trip, LiveFix fix, {required String crewId, String by = ''}) => {
  'busId': trip.busId,
  'bus': trip.bus,
  'tripId': trip.id,
  'kind': trip.kind.code,
  'active': true,
  'lat': fix.lat,
  'lng': fix.lng,
  if (fix.heading != null && fix.heading! >= 0) 'heading': fix.heading,
  if (fix.speed != null && fix.speed! >= 0) 'speed': fix.speed,
  if (fix.accuracy != null && fix.accuracy! >= 0) 'accuracy': fix.accuracy,
  'at': fix.at.toUtc().toIso8601String(),
  'atMs': fix.at.millisecondsSinceEpoch,
  'crewId': crewId,
  if (by.isNotEmpty) 'by': by,
};

/// Merged into `tr_live/{busId}` when the trip ends or sharing stops.
Map<String, dynamic> liveStopPayload(Trip trip, DateTime now, {required String crewId, String by = ''}) => {
  'busId': trip.busId,
  'bus': trip.bus,
  'tripId': trip.id,
  'kind': trip.kind.code,
  'active': false,
  'at': now.toUtc().toIso8601String(),
  'atMs': now.millisecondsSinceEpoch,
  'crewId': crewId,
  if (by.isNotEmpty) 'by': by,
};
