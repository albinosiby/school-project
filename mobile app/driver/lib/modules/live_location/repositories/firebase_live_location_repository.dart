import 'package:cloud_firestore/cloud_firestore.dart';
import '../../../utils/services/firebase/crew_session.dart';
import '../../trips/models/trip_models.dart';
import '../models/live_location_models.dart';
import 'live_location_repository_interface.dart';

/// `tr_live/{busId}` (contract 14.10). The rules accept a position only while `tr_trips/{tripId}` of the crew member's
/// bus is active. Writes go through Firestore's offline queue, so a short loss of signal does not lose the last fix.
class FirebaseLiveLocationRepository implements ILiveLocationRepository {
  FirebaseLiveLocationRepository(this._session, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final CrewSession _session;
  final DateTime Function() _clock;

  DocumentReference<Json> _doc(String busId) => _session.col('tr_live').doc(busId);

  @override
  Future<void> publish(Trip trip, LiveFix fix) =>
      _doc(trip.busId).set(livePayload(trip, fix, crewId: _session.crewId, by: _session.me?.name ?? ''));

  @override
  Future<void> stop(Trip trip) => _doc(trip.busId)
      .set(liveStopPayload(trip, _clock(), crewId: _session.crewId, by: _session.me?.name ?? ''), SetOptions(merge: true));
}
