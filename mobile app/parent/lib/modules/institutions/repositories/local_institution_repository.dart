import '../../../utils/services/mock_latency.dart';
import '../../auth/repositories/auth_demo_data.dart';
import '../models/institution.dart';
import 'institution_repository_interface.dart';

/// Local backend: a few demo schools. Only [AuthDemoData.schoolId] has the demo family.
class LocalInstitutionRepository extends CachedInstitutionRepository {
  LocalInstitutionRepository(super.storage);

  static const demo = [
    Institution(id: 'sch_delhi_public', name: 'Delhi Public School', short: 'DPS', city: 'Bengaluru', board: 'CBSE'),
    Institution(
      id: AuthDemoData.schoolId,
      name: AuthDemoData.school,
      short: 'GIS',
      city: 'New Delhi',
      board: AuthDemoData.board,
      affiliation: AuthDemoData.affiliation,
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
