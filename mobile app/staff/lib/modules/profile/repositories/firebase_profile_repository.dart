import 'dart:async';
import '../../../utils/services/firebase/staff_session.dart';
import '../models/profile_models.dart';
import 'profile_repository_interface.dart';

/// Office staff: `staff/{staffId}`; bus helpers: `tr_crew/{crewId}` (the crew rules do not open `staff`). Both read
/// `school/school` for the school name.
class FirebaseProfileRepository implements IProfileRepository {
  FirebaseProfileRepository(this._session, {Future<void> Function()? buildStaffCard}) : _buildStaffCard = buildStaffCard; // ignore: prefer_initializing_formals
  final StaffSession _session;

  /// Asks the server to build `staff_self` when it is missing (getMobileSchoolContext with refreshAttendance).
  final Future<void> Function()? _buildStaffCard;
  var _askedForCard = false;

  /// Own HR card (`staff_self/{staffId}`), or null while it is missing or unreadable.
  Stream<Map<String, dynamic>?> _card(String staffId) {
    if (staffId.isEmpty) return Stream.value(null);
    return _session.col('staff_self').doc(staffId).snapshots().map<Map<String, dynamic>?>((s) {
      if (!s.exists && !_askedForCard && _buildStaffCard != null) {
        _askedForCard = true;
        _buildStaffCard().catchError((_) {}); // best effort: the listener picks the card up when it lands
      }
      return s.data();
    }).transform(StreamTransformer.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
  }

  @override
  Stream<StaffProfile> watch() => _session.whenReady(() {
    final u = _session.user!;
    final school = _session.col('school').doc('school').snapshots().map((s) => '${s.data()?['name'] ?? ''}');
    final record = u.isHelper ? _session.crewDoc.snapshots() : _session.col('staff').doc(u.staffId).snapshots();
    final photo = u.staffId.isEmpty
        ? Stream<String?>.value(null)
        : _session.col('staff_hr_photos').doc(u.staffId).snapshots().map<String?>((s) => s.data()?['image'] as String?)
            .transform(StreamTransformer<String?, String?>.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
    return combineLatestAll([record.map((s) => s.data()), school, _card(u.staffId), photo]).map((v) {
      final data = v[0] as Map<String, dynamic>?;
      final name = v[1] as String;
      final profile = u.isHelper
          ? StaffProfile.fromCrew(data, fallbackName: u.name, email: u.email, schoolName: name)
          : StaffProfile.fromStaff(data, fallbackName: u.name, designation: u.designation, email: u.email, schoolName: name);
      return profile.withStaffCard(v[2] as Map<String, dynamic>?).withPhoto(v[3] as String?);
    });
  });
}
