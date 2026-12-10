import '../../../utils/services/data_store.dart';
import '../models/assignment_slot_models.dart';

/// The graded assignments of the teacher's classes and subjects (`asg_slots`) and the class rosters to mark.
abstract class IAssignmentSlotRepository {
  Future<List<AssignmentSlot>> getAll();
  Future<AssignmentSlot?> get(String id);

  /// Active students of the slot's class: (id, name, roll), by roll.
  Future<List<({String id, String name, String roll})>> roster(String classId);
  Future<void> save(String id, {required String title, required String date, required Map<String, int> marks});
  Stream<void> watch();
}

class LocalAssignmentSlotRepository implements IAssignmentSlotRepository {
  LocalAssignmentSlotRepository(this._db);
  final DataStore _db;
  static const _c = 'asg_slots';

  @override
  Future<List<AssignmentSlot>> getAll() async => [for (final r in _db.list(_c)) AssignmentSlot.fromJson(r)];

  @override
  Future<AssignmentSlot?> get(String id) async {
    final r = _db.byId(_c, id);
    return r == null ? null : AssignmentSlot.fromJson(r);
  }

  @override
  Future<List<({String id, String name, String roll})>> roster(String classId) async {
    final rows = [for (final s in _db.list('students')) if (s['classId'] == classId) (id: '${s['id']}', name: '${s['name'] ?? ''}', roll: '${s['roll'] ?? ''}')];
    return rows..sort((a, b) => (int.tryParse(a.roll) ?? 0).compareTo(int.tryParse(b.roll) ?? 0));
  }

  @override
  Future<void> save(String id, {required String title, required String date, required Map<String, int> marks}) async => _db.update(_c, id, {'title': title.trim(), 'date': date, 'marks': marks});

  @override
  Stream<void> watch() => _db.watch({_c, 'students'});
}
