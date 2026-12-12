import '../models/gate_pass_models.dart';

abstract class IGatePassRepository {
  Stream<bool> watchEnabled();
  Stream<List<StaffGatePass>> watchPasses();
  Future<StaffGatePass> createPass({required String date, required String time, String returnTime = '', required String reason});
  Future<StaffGatePass> updatePass(StaffGatePass existing, {required String date, required String time, String returnTime = '', required String reason});
  Future<void> withdrawPass(String id);
}
