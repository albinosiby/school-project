import '../models/auth_models.dart';

/// Sign-in for the teacher app. The teacher picks the school first; Firebase then signs in with email + password or
/// Google and `users/{uid}` must be a teacher of that school ([schoolId]).
abstract class IAuthRepository {
  AuthUser? get currentUser;

  /// The persisted session, or null when signed out.
  Future<AuthUser?> restoreSession();

  /// Throws [AuthFailure] with a user-facing message (wrong password, not a teacher account, another school...).
  Future<AuthUser> signIn({required String schoolId, required String email, required String password});

  /// Google sign-in to [schoolId]. Works only for an email the school admin has registered for a teacher.
  /// Throws [AuthCancelled] when the teacher closes the Google picker.
  Future<AuthUser> signInWithGoogle({required String schoolId});

  Future<void> sendPasswordReset(String email);
  Future<void> signOut();
}
