import '../models/leave_models.dart';

abstract class ILeaveRepository {
  /// Cache-first: own leave requests, newest first.
  Stream<List<CrewLeave>> watch();

  /// Cache-first: the role's yearly quota per crew leave type (`staff_self.leaveQuota`); empty when none is set.
  Stream<Map<String, int>> watchQuota();
  Future<CrewLeave> apply({required String type, required String from, required String to, required String reason});
  Future<void> withdraw(String id);
}
