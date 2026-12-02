import '../models/profile_models.dart';

abstract class IProfileRepository {
  /// Cache-first: the signed-in member's profile and school name, updated live.
  Stream<StaffProfile> watch();
}
