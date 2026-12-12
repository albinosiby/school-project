import 'package:school_sync/school_sync.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/gate_pass_models.dart';
import 'gate_pass_repository_interface.dart';

/// `gate_passes` for parents (DATA_CONTRACT §20.2): a guardian asks for an own child while `school/school.gatePass` is true.
class FirebaseGatePassRepository implements IGatePassRepository {
  FirebaseGatePassRepository(this._session);
  final ParentSession _session;

  @override
  Stream<bool> watchEnabled() => _session.whenReady(
        () => _session.col('school').doc('school').snapshots().map((s) => s.data()?['gatePass'] == true),
      );

  @override
  Stream<List<GatePass>> watchPasses(String childId) => _session.whenReady(
        () => _session.col('gate_passes').where('studentId', isEqualTo: childId).snapshots().map((q) {
          final list = [for (final d in q.docs) _fromDoc(d.id, d.data())]..sort((a, b) => b.at.compareTo(a.at));
          return list;
        }),
      );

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
    final child = await _session.student(childId);
    final classId = '${child['classId'] ?? ''}';
    final classLabel = schoolClassLabel(
      grade: '${child['grade'] ?? ''}',
      section: '${child['section'] ?? ''}',
      classId: classId,
    );
    final id = 'gp_${DateTime.now().millisecondsSinceEpoch.toRadixString(36)}';
    final now = DateTime.now().toIso8601String();
    final name = '${child['name'] ?? ''}'.trim();
    final data = {
      'id': id,
      'kind': 'student',
      'studentId': childId,
      'classId': classId,
      'classLabel': classLabel,
      'parentUid': _session.uid,
      'name': name.isEmpty ? 'Student' : name,
      'date': date,
      'time': time,
      'returnTime': returnTime.trim(),
      'reason': reason.trim(),
      'pickup': pickup.trim(),
      'pickupPhone': pickupPhone.trim(),
      'status': 'Pending',
      'at': now,
      'updatedAt': now,
      'updatedBy': _session.uid,
    };
    await _session.col('gate_passes').doc(id).set(data);
    return _fromDoc(id, data);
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
    final now = DateTime.now().toIso8601String();
    final data = {
      'id': existing.id,
      'kind': 'student',
      'studentId': existing.studentId,
      'classId': existing.classId,
      'classLabel': existing.classLabel,
      'parentUid': _session.uid,
      'name': existing.name,
      'date': date,
      'time': time,
      'returnTime': returnTime.trim(),
      'reason': reason.trim(),
      'pickup': pickup.trim(),
      'pickupPhone': pickupPhone.trim(),
      'status': 'Pending',
      'at': existing.at.isEmpty ? now : existing.at,
      'updatedAt': now,
      'updatedBy': _session.uid,
    };
    await _session.col('gate_passes').doc(existing.id).set(data);
    return _fromDoc(existing.id, data);
  }

  @override
  Future<void> withdrawPass(String id) => _session.col('gate_passes').doc(id).delete();

  static GatePass _fromDoc(String id, Json d) => GatePass(
        id: id,
        studentId: '${d['studentId'] ?? ''}',
        classId: '${d['classId'] ?? ''}',
        classLabel: '${d['classLabel'] ?? ''}',
        name: '${d['name'] ?? ''}',
        date: '${d['date'] ?? ''}',
        time: '${d['time'] ?? ''}',
        returnTime: '${d['returnTime'] ?? ''}',
        reason: '${d['reason'] ?? ''}',
        pickup: '${d['pickup'] ?? ''}',
        pickupPhone: '${d['pickupPhone'] ?? ''}',
        status: '${d['status'] ?? 'Pending'}',
        at: '${d['at'] ?? ''}',
        decisionNote: '${d['decisionNote'] ?? ''}',
        decidedAt: '${d['decidedAt'] ?? ''}',
      );
}
