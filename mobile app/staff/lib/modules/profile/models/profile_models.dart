import 'package:equatable/equatable.dart';

/// What Profile and the headers show about the signed-in member. Office staff: the `staff/{staffId}` directory record
/// (never `staff_hr`, which is private to the office). Bus helpers: their `tr_crew/{crewId}` record.
class StaffProfile extends Equatable {
  const StaffProfile({
    required this.name,
    required this.designation,
    this.empId = '',
    this.phone = '',
    this.email = '',
    this.department = '',
    this.joined = '',
    this.status = '',
    this.schoolName = '',
    this.bus = '',
    this.bloodGroup = '',
    this.address = '',
    this.emergency = '',
  });
  final String name, designation, empId, phone, email, department, joined, status, schoolName, bus, bloodGroup, address, emergency;

  /// Fills in what the school office keeps in Staff & HR, from the server-built `staff_self/{staffId}` card
  /// (functions/staffSelf.js; never `staff_hr` itself): official employee id, joining date, blood group, address and
  /// emergency contact; the directory / crew record's own phone and joining date win when they are set.
  StaffProfile withStaffCard(Map<String, dynamic>? card) {
    if (card == null) return this;
    String t(Object? v) => v == null ? '' : '$v'.trim();
    Map<String, dynamic> m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
    final current = m(m(card['addresses'])['current']), em = m(card['emergency']);
    final address = [current['line1'], current['line2'], current['city'], current['district'], current['state'], current['pin']]
        .map(t)
        .where((v) => v.isNotEmpty)
        .join(', ');
    final relation = t(em['relationship']);
    final emergency = [
      if (t(em['name']).isNotEmpty) '${t(em['name'])}${relation.isEmpty ? '' : ' ($relation)'}',
      if (t(em['mobile']).isNotEmpty) t(em['mobile']),
    ].join(' · ');
    String pick(String mine, String hr) => mine.trim().isNotEmpty ? mine : hr;
    return StaffProfile(
      name: name,
      designation: designation,
      empId: t(card['empId']).isNotEmpty ? t(card['empId']) : empId,
      phone: pick(phone, t(card['phone'])),
      email: email,
      department: pick(department, t(card['department'])),
      joined: pick(joined, t(card['joined'])),
      status: status,
      schoolName: schoolName,
      bus: bus,
      bloodGroup: t(card['bloodGroup']),
      address: address,
      emergency: emergency,
    );
  }

  /// From the `staff` directory record (only the fields the apps use; contract section 3).
  factory StaffProfile.fromStaff(Map<String, dynamic>? j, {required String fallbackName, required String designation, required String email, String schoolName = ''}) =>
      StaffProfile(
        name: '${j?['name'] ?? ''}'.isEmpty ? fallbackName : '${j!['name']}',
        designation: '${j?['designation'] ?? ''}'.isEmpty ? designation : '${j!['designation']}',
        empId: '${j?['empId'] ?? ''}',
        phone: '${j?['phone'] ?? ''}',
        email: '${j?['email'] ?? ''}'.isEmpty ? email : '${j!['email']}',
        department: '${j?['department'] ?? ''}',
        joined: '${j?['joined'] ?? ''}',
        status: '${j?['status'] ?? ''}',
        schoolName: schoolName,
      );

  /// From the helper's `tr_crew` record.
  factory StaffProfile.fromCrew(Map<String, dynamic>? j, {required String fallbackName, required String email, String schoolName = ''}) => StaffProfile(
    name: '${j?['name'] ?? ''}'.isEmpty ? fallbackName : '${j!['name']}',
    designation: 'Bus Helper',
    empId: '${j?['empId'] ?? ''}',
    phone: '${j?['phone'] ?? ''}',
    email: '${j?['email'] ?? ''}'.isEmpty ? email : '${j!['email']}',
    department: 'Transport',
    joined: '${j?['joined'] ?? ''}',
    status: '${j?['status'] ?? ''}',
    schoolName: schoolName,
    bus: '${j?['bus'] ?? ''}',
  );

  @override
  List<Object?> get props => [name, designation, empId, phone, email, department, joined, status, schoolName, bus, bloodGroup, address, emergency];
}
