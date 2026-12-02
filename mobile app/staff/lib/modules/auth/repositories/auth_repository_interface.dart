import '../models/auth_models.dart';

abstract class IAuthRepository {
  /// School email + password. Throws [AppException] with a readable message; a login of another app (teacher, driver,
  /// parent, admin) is signed out again and throws its refusal message.
  Future<StaffUser> signIn(String email, String password);

  /// The saved session, or null.
  Future<StaffUser?> restore();
  Future<void> sendPasswordReset(String email);
  Future<void> signOut();
}
