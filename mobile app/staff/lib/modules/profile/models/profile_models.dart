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
  });
  final String name, designation, empId, phone, email, department, joined, status, schoolName, bus;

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
  List<Object?> get props => [name, designation, empId, phone, email, department, joined, status, schoolName, bus];
}
