import '../../../di/demo_data.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/institution.dart';
import 'institution_repository_interface.dart';

/// Local backend: a few demo schools. Only [DemoStore.schoolId] has the demo crew.
class LocalInstitutionRepository extends CachedInstitutionRepository {
  LocalInstitutionRepository(super.storage);

  static const demo = [
    Institution(id: 'sch_delhi_public', name: 'Delhi Public School', short: 'DPS', city: 'Bengaluru', board: 'CBSE'),
    Institution(
      id: DemoStore.schoolId,
      name: DemoStore.schoolName,
      short: 'GIS',
      city: 'Gurugram',
      board: 'CBSE',
      affiliation: 'CBSE affiliated',
    ),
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
