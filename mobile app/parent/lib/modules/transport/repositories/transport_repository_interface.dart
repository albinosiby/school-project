import '../models/transport_models.dart';

abstract class ITransportRepository {
  /// Cache-first stream of the child's bus, its crew and today's trip status.
  Stream<BusTrip> watchTrip(String childId);

  /// Cache-first stream of the live GPS of [busId] (`tr_live/{busId}`, contract 14.10); null before the crew first
  /// share a position. Keeps emitting while the bus moves.
  Stream<BusLocation?> watchLive(String busId);

  /// Turns a "notify me" alert on or off (pushes the updated trip through [watchTrip]).
  Future<void> setAlert(String childId, BusAlert alert, bool enabled);

  /// The child's RFID gate tap on [day], if any.
  Future<GateEntry?> gateEntryOn(String childId, DateTime day);
}
