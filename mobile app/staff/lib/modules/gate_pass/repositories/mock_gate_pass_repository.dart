import 'dart:async';
import '../models/gate_pass_models.dart';
import 'gate_pass_repository_interface.dart';

class MockGatePassRepository implements IGatePassRepository {
  final _ctrl = StreamController<void>.broadcast();
  final List<StaffGatePass> _rows = [];

  @override
  Stream<bool> watchEnabled() => Stream.value(true);

  @override
  Stream<List<StaffGatePass>> watchPasses() async* {
    yield List.unmodifiable(_rows);
    await for (final _ in _ctrl.stream) {
      yield List.unmodifiable(_rows);
    }
  }

  @override
  Future<StaffGatePass> createPass({required String date, required String time, String returnTime = '', required String reason}) async {
    final row = StaffGatePass(
      id: 'gp_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}',
      staffId: 'stf_demo',
      name: 'Staff Member',
      date: date,
      time: time,
      returnTime: returnTime.trim(),
      reason: reason.trim(),
      status: 'Pending',
      at: DateTime.now().toIso8601String(),
    );
    _rows.insert(0, row);
    _ctrl.add(null);
    return row;
  }

  @override
  Future<StaffGatePass> updatePass(StaffGatePass existing, {required String date, required String time, String returnTime = '', required String reason}) async {
    final updated = existing.copyWith(date: date, time: time, returnTime: returnTime.trim(), reason: reason.trim());
    final i = _rows.indexWhere((r) => r.id == existing.id);
    if (i >= 0) _rows[i] = updated;
    _ctrl.add(null);
    return updated;
  }

  @override
  Future<void> withdrawPass(String id) async {
    _rows.removeWhere((r) => r.id == id);
    _ctrl.add(null);
  }
}
