import '../models/crew_models.dart';

abstract class ICrewRepository {
  /// Cache-first: the signed-in helper, their bus, the bus's driver (partner) and the school name; follows bus changes.
  Stream<CrewContext> watchContext();
}
