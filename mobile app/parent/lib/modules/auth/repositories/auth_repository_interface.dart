import '../../family/models/family_models.dart';

/// Sign-in to one chosen school: email + password, or Google with the email the school registered.
/// Every sign-in checks that the login is a parent login of [schoolId]; otherwise it signs out again and throws
/// [AppException] with the reason.
abstract class IAuthRepository {
  /// Email and password. Throws [AppException] with a readable message on bad credentials, no network, too many
  /// attempts, a disabled login, or a login of another school.
  Future<Guardian> signInWithEmail({required String schoolId, required String email, required String password});

  /// Google account picker, then the same checks as [signInWithEmail]. Returns null when the picker was cancelled.
  Future<Guardian?> signInWithGoogle({required String schoolId});

  /// Sends a password reset email to [email]. Throws [AppException] for an invalid email or when it cannot be sent.
  Future<void> sendPasswordReset(String email);

  /// The guardian of the saved session, or null when signed out.
  Future<Guardian?> currentGuardian();
  Future<void> logout();
}
