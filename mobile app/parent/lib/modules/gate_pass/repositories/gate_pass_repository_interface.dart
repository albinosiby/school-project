import '../models/gate_pass_models.dart';

abstract class IGatePassRepository {
  Stream<bool> watchEnabled();
  Stream<List<GatePass>> watchPasses(String childId);
  Future<GatePass> createPass({
    required String childId,
    required String date,
    required String time,
    String returnTime = '',
    required String reason,
    String pickup = '',
    String pickupPhone = '',
  });
  Future<GatePass> updatePass(
    GatePass existing, {
    required String date,
    required String time,
    String returnTime = '',
    required String reason,
    String pickup = '',
    String pickupPhone = '',
  });
  Future<void> withdrawPass(String id);
}
