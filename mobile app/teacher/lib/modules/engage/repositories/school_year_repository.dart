import '../../../utils/services/data_store.dart';
import '../models/school_year_models.dart';

/// The academic calendar and the exam timetable of the teacher's classes (`cal_year`: demo rows locally, built from
/// `school/calendar`, `exm_cycles` and `exm_papers` on the shared backend).
abstract class ISchoolYearRepository {
  Future<List<YearRow>> getAll();
  Stream<void> watch();
}

class LocalSchoolYearRepository implements ISchoolYearRepository {
  LocalSchoolYearRepository(this._db);
  final DataStore _db;
  static const _c = 'cal_year';

  @override
  Future<List<YearRow>> getAll() async => [for (final r in _db.list(_c)) YearRow.fromJson(r)];

  @override
  Stream<void> watch() => _db.watch({_c});
}
