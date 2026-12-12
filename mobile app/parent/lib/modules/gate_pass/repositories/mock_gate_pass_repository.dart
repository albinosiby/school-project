import 'dart:async';
import '../models/gate_pass_models.dart';
import 'gate_pass_repository_interface.dart';

class MockGatePassRepository implements IGatePassRepository {
  final _ctrl = StreamController<void>.broadcast();
  final List<GatePass> _rows = [];

  @override
  Stream<bool> watchEnabled() => Stream.value(true);

  @override
  Stream<List<GatePass>> watchPasses(String childId) async* {
    yield _for(childId);
    await for (final _ in _ctrl.stream) {
      yield _for(childId);
    }
  }

  List<GatePass> _for(String childId) =>
      _rows.where((r) => r.studentId == childId).toList()..sort((a, b) => b.at.compareTo(a.at));

  @override
  Future<GatePass> createPass({
    required String childId,
    required String date,
    required String time,
    String returnTime = '',
    required String reason,
    String pickup = '',
    String pickupPhone = '',
  }) async {
    final row = GatePass(
      id: 'gp_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}',
      studentId: childId,
      name: 'Student',
      date: date,
      time: time,
      returnTime: returnTime.trim(),
      reason: reason.trim(),
      pickup: pickup.trim(),
      pickupPhone: pickupPhone.trim(),
      status: 'Pending',
      at: DateTime.now().toIso8601String(),
    );
    _rows.insert(0, row);
    _ctrl.add(null);
    return row;
  }

  @override
  Future<GatePass> updatePass(
    GatePass existing, {
    required String date,
    required String time,
    String returnTime = '',
    required String reason,
    String pickup = '',
    String pickupPhone = '',
  }) async {
    final updated = existing.copyWith(
      date: date,
      time: time,
      returnTime: returnTime.trim(),
      reason: reason.trim(),
      pickup: pickup.trim(),
      pickupPhone: pickupPhone.trim(),
    );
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
