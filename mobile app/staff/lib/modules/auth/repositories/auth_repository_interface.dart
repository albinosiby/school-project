import '../../institutions/models/institution.dart';
import '../models/auth_models.dart';

abstract class IAuthRepository {
  /// School email + password at [school] (picked on the sign-in screen). Throws [AppException] with a readable
  /// message; a login of another app (teacher, driver, parent, admin) or of another school is signed out again and
  /// throws its refusal message.
  Future<StaffUser> signIn({required Institution school, required String email, required String password});

  /// The saved session, or null.
  Future<StaffUser?> restore();
  Future<void> sendPasswordReset(String email);
  Future<void> signOut();
}
