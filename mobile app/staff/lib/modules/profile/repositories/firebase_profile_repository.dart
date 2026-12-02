import '../../../utils/services/firebase/staff_session.dart';
import '../models/profile_models.dart';
import 'profile_repository_interface.dart';

/// Office staff: `staff/{staffId}`; bus helpers: `tr_crew/{crewId}` (the crew rules do not open `staff`). Both read
/// `school/school` for the school name.
class FirebaseProfileRepository implements IProfileRepository {
  FirebaseProfileRepository(this._session);
  final StaffSession _session;

  @override
  Stream<StaffProfile> watch() => _session.whenReady(() {
    final u = _session.user!;
    final school = _session.col('school').doc('school').snapshots().map((s) => '${s.data()?['name'] ?? ''}');
    final record = u.isHelper ? _session.crewDoc.snapshots() : _session.col('staff').doc(u.staffId).snapshots();
    return combineLatestAll([record.map((s) => s.data()), school]).map((v) {
      final data = v[0] as Map<String, dynamic>?;
      final name = v[1] as String;
      return u.isHelper
          ? StaffProfile.fromCrew(data, fallbackName: u.name, email: u.email, schoolName: name)
          : StaffProfile.fromStaff(data, fallbackName: u.name, designation: u.designation, email: u.email, schoolName: name);
    });
  });
}
