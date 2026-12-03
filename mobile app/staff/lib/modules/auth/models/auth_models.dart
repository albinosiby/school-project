import 'package:equatable/equatable.dart';
import '../../../utils/exceptions/app_exception.dart';

/// Which experience a login gets (`users/{uid}.role`, data contract section 1).
enum StaffRole {
  /// `role == "staff"`: principal, vice principal, accountant, office administrator, office staff, general staff.
  office,

  /// `role == "attendant"`: the bus helper who rides with the driver (contract 14.1).
  helper,
}

/// Designation labels of `users.staffRole` (website/functions/staffRoles.json).
const kStaffRoleLabels = {
  'principal': 'Principal',
  'vice_principal': 'Vice Principal',
  'accountant': 'Accountant',
  'office_administrator': 'Office Administrator',
  'office_staff': 'Office Staff',
  'general_staff': 'General Staff',
  'helper': 'Bus Helper',
};

/// Readable designation: the label of a known code, else the stored text, else a role default.
String designationLabel(String? code, StaffRole role) {
  final c = (code ?? '').trim();
  if (c.isEmpty) return role == StaffRole.helper ? 'Bus Helper' : 'School Staff';
  return kStaffRoleLabels[c] ?? c;
}

/// The message shown when the login belongs to a school other than the one picked on sign-in (the login is signed out
/// again).
String otherSchoolRefusal(String schoolName) =>
    'This account is not registered at $schoolName. Pick the right school and try again.';

/// The message shown when a login of another app signs in here (the login is signed out again).
String? roleRefusal(String role) => switch (role) {
  'staff' || 'attendant' => null,
  'teacher' => 'Teachers use the Edvio Teacher app',
  'driver' => 'Drivers use the Edvio Driver app',
  _ => 'This app is for school staff',
};

/// The signed-in login: `users/{uid}` of role `staff` (office) or `attendant` (bus helper).
class StaffUser extends Equatable {
  const StaffUser({
    required this.uid,
    required this.email,
    required this.name,
    required this.schoolId,
    required this.role,
    this.staffId = '',
    this.staffRole = '',
    this.crewId = '',
  });
  final String uid, email, name, schoolId, staffId, staffRole, crewId;
  final StaffRole role;

  bool get isOffice => role == StaffRole.office;
  bool get isHelper => role == StaffRole.helper;
  String get designation => designationLabel(staffRole, role);
  String get firstName => name.trim().isEmpty ? 'there' : name.trim().split(RegExp(r'\s+')).first;

  /// Builds the session user from `users/{uid}`; throws an [AppException] with the refusal message for every other
  /// kind of login (teacher, driver, parent, admin) or an incomplete staff login.
  factory StaffUser.fromUserDoc(String uid, Map<String, dynamic>? d, {String email = ''}) {
    if (d == null || '${d['schoolId'] ?? ''}'.isEmpty) {
      throw AppException(message: 'This account is not linked to a school. Ask the school office to create your login.', statusCode: 403);
    }
    final role = '${d['role'] ?? ''}';
    final refusal = roleRefusal(role);
    if (refusal != null) throw AppException(message: refusal, statusCode: 403);
    final staffId = '${d['staffId'] ?? ''}';
    final crewId = '${d['crewId'] ?? ''}';
    if (role == 'staff' && staffId.isEmpty) {
      throw AppException(message: 'Your login has no staff profile yet. Ask the school office to complete it.', statusCode: 403);
    }
    if (role == 'attendant' && crewId.isEmpty) {
      throw AppException(message: 'Your login has no bus crew profile yet. Ask the transport office to complete it.', statusCode: 403);
    }
    return StaffUser(
      uid: uid,
      email: '${d['email'] ?? email}',
      name: '${d['name'] ?? ''}',
      schoolId: '${d['schoolId']}',
      role: role == 'attendant' ? StaffRole.helper : StaffRole.office,
      staffId: staffId,
      staffRole: '${d['staffRole'] ?? (role == 'attendant' ? 'helper' : '')}',
      crewId: crewId,
    );
  }

  @override
  List<Object?> get props => [uid, email, name, schoolId, role, staffId, staffRole, crewId];
}

/// Form checks of the sign-in screens.
class AuthValidators {
  AuthValidators._();
  static String? email(String? v) {
    final s = (v ?? '').trim();
    if (s.isEmpty) return 'Enter your school email';
    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]{2,}$').hasMatch(s) ? null : 'Enter a valid email address';
  }

  static String? password(String? v) => (v ?? '').isEmpty ? 'Enter your password' : null;
}
