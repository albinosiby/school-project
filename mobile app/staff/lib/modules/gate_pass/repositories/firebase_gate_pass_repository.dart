import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/staff_session.dart';
import '../models/gate_pass_models.dart';
import 'gate_pass_repository_interface.dart';

/// `gate_passes` for office staff (`users.role == 'staff'`, DATA_CONTRACT §20.2).
class FirebaseGatePassRepository implements IGatePassRepository {
  FirebaseGatePassRepository(this._session);
  final StaffSession _session;

  bool get _allowed => _session.user?.isOffice == true && _session.staffId.isNotEmpty;

  @override
  Stream<bool> watchEnabled() => _session.whenReady(() {
        if (!_allowed) return Stream.value(false);
        return _session.col('school').doc('school').snapshots().map((s) => s.data()?['gatePass'] == true);
      });

  @override
  Stream<List<StaffGatePass>> watchPasses() => _session.whenReady(() {
        if (!_allowed) return Stream.value(const []);
        return _session.col('gate_passes').where('staffId', isEqualTo: _session.staffId).snapshots().map((q) {
          final list = [for (final d in q.docs) _fromDoc(d.id, d.data())]..sort((a, b) => b.at.compareTo(a.at));
          return list;
        });
      });

  @override
  Future<StaffGatePass> createPass({required String date, required String time, String returnTime = '', required String reason}) async {
    if (!_allowed) throw AppException(message: 'Gate passes are available for office staff.');
    final staffId = _session.staffId;
    var name = _session.name.trim();
    if (name.isEmpty) {
      final staff = (await _session.col('staff').doc(staffId).get()).data();
      name = '${staff?['name'] ?? _session.user?.name ?? staffId}'.trim();
    }
    final id = 'gp_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}';
    final now = nowUtc();
    final data = {
      'id': id,
      'kind': 'staff',
      'staffId': staffId,
      'teacherId': staffId,
      'name': name.isEmpty ? staffId : name,
      'date': date,
      'time': time,
      'returnTime': returnTime.trim(),
      'reason': reason.trim(),
      'status': 'Pending',
      'at': now,
      ..._session.stamp(),
    };
    await _session.col('gate_passes').doc(id).set(data);
    return _fromDoc(id, data);
  }

  @override
  Future<StaffGatePass> updatePass(StaffGatePass existing, {required String date, required String time, String returnTime = '', required String reason}) async {
    if (!_allowed) throw AppException(message: 'Gate passes are available for office staff.');
    final now = nowUtc();
    final data = {
      'id': existing.id,
      'kind': 'staff',
      'staffId': _session.staffId,
      'teacherId': _session.staffId,
      'name': existing.name,
      'date': date,
      'time': time,
      'returnTime': returnTime.trim(),
      'reason': reason.trim(),
      'status': 'Pending',
      'at': existing.at.isEmpty ? now : existing.at,
      ..._session.stamp(),
    };
    await _session.col('gate_passes').doc(existing.id).set(data);
    return _fromDoc(existing.id, data);
  }

  @override
  Future<void> withdrawPass(String id) => _session.col('gate_passes').doc(id).delete();

  static StaffGatePass _fromDoc(String id, Json d) => StaffGatePass(
        id: id,
        staffId: '${d['staffId'] ?? ''}',
        name: '${d['name'] ?? ''}',
        date: '${d['date'] ?? ''}',
        time: '${d['time'] ?? ''}',
        returnTime: '${d['returnTime'] ?? ''}',
        reason: '${d['reason'] ?? ''}',
        status: '${d['status'] ?? 'Pending'}',
        at: '${d['at'] ?? ''}',
        decisionNote: '${d['decisionNote'] ?? ''}',
        decidedAt: '${d['decidedAt'] ?? ''}',
      );
}
