import '../../../di/demo_fixture.g.dart';
import '../../auth/repositories/local_auth_repository.dart';
import '../models/institution.dart';
import 'institution_repository_interface.dart';

/// Local backend: a few demo schools. Only [demoSchool] (the seeded Greenfield school, [LocalAuthRepository.schoolId])
/// has the demo teacher; the others are there so the search has something to find.
class LocalInstitutionRepository extends CachedInstitutionRepository {
  LocalInstitutionRepository(super.storage);

  /// The school of the demo teacher (the seed data's `fixtureSchool`).
  static final demoSchool = Institution(
    id: LocalAuthRepository.schoolId,
    name: '${fixtureSchool['name']}',
    short: 'GIS',
    city: '${fixtureSchool['city'] ?? ''}',
    board: '${fixtureSchool['board'] ?? ''}',
    affiliation: '${fixtureSchool['affiliation'] ?? ''}',
  );

  static final demo = [
    const Institution(id: 'sch_delhi_public', name: 'Delhi Public School', short: 'DPS', city: 'Bengaluru', board: 'CBSE'),
    demoSchool,
    const Institution(id: 'sch_st_marys', name: "St. Mary's Convent School", short: 'SMCS', city: 'Kochi', board: 'ICSE'),
    const Institution(id: 'sch_vidya_niketan', name: 'Vidya Niketan Senior Secondary', short: 'VNSS', city: 'Pune', board: 'State Board'),
  ];

  @override
  Future<List<Institution>> fetch() async => demo;
}
