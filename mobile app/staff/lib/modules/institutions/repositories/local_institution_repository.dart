import '../../../di/demo_data.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/institution.dart';
import 'institution_repository_interface.dart';

/// Local backend: a few demo schools. Only [DemoStore.schoolId] has the demo staff logins.
class LocalInstitutionRepository extends CachedInstitutionRepository {
  LocalInstitutionRepository(super.storage);

  /// The demo school of [DemoStore].
  static const demoSchool = Institution(
    id: DemoStore.schoolId,
    name: DemoStore.schoolName,
    short: 'GIS',
    city: 'New Delhi',
    board: 'CBSE',
    affiliation: 'CBSE affiliation no. 2730xxx',
  );

  static const demo = [
    Institution(id: 'sch_delhi_public', name: 'Delhi Public School', short: 'DPS', city: 'Bengaluru', board: 'CBSE'),
    demoSchool,
    Institution(id: 'sch_st_marys', name: "St. Mary's Convent School", short: 'SMCS', city: 'Kochi', board: 'ICSE'),
    Institution(
      id: 'sch_vidya_niketan',
      name: 'Vidya Niketan Senior Secondary',
      short: 'VNSS',
      city: 'Pune',
      board: 'State Board',
    ),
  ];

  @override
  Future<List<Institution>> fetch() async {
    await MockLatency.wait();
    return demo;
  }
}
