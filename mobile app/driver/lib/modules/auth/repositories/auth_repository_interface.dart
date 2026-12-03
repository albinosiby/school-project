import '../models/auth_models.dart';

abstract class IAuthRepository {
  /// Email + password set from the school's invite, at the school picked on sign-in ([schoolId], named [schoolName]
  /// in messages). Throws [AppException] with a readable message; a bus helper's login is refused with
  /// [AppConstants.helperUsesStaffApp], and a login of another school with [AppConstants.notAtSchool]; both are
  /// signed out again.
  Future<CrewUser> signIn(String email, String password, {required String schoolId, required String schoolName});

  /// The saved session, or null. A saved login the app no longer accepts (a bus helper) is signed out and throws
  /// [AppException] with the reason.
  Future<CrewUser?> restore();
  Future<void> sendPasswordReset(String email);
  Future<void> signOut();
}
