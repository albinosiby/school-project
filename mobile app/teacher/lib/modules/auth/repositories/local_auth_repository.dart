import '../../../utils/services/data_store.dart';
import '../models/auth_models.dart';
import 'auth_repository_interface.dart';
import 'firebase_auth_repository.dart' show otherSchoolMessage;

/// Local backend: no login. The demo teacher is always signed in; signing in on the login page only works at the demo
/// school ([schoolId], listed by the local school directory), like the Firebase backend checks the picked school.
class LocalAuthRepository implements IAuthRepository {
  LocalAuthRepository(this._db);
  final DataStore _db;

  /// The demo teacher's school id (the local school directory lists it as the seeded Greenfield school).
  static const schoolId = 'local';

  AuthUser get _me {
    final me = _db.doc('me');
    return AuthUser(uid: 'local', email: '${me['email'] ?? ''}', name: '${me['name'] ?? ''}', schoolId: schoolId, staffId: 'stf_025');
  }

  AuthUser _at(String school) {
    if (school != schoolId) throw AuthFailure(otherSchoolMessage(null));
    return _me;
  }

  @override
  AuthUser? get currentUser => _me;

  @override
  Future<AuthUser?> restoreSession() async => _me;

  @override
  Future<AuthUser> signIn({required String schoolId, required String email, required String password}) async => _at(schoolId);

  @override
  Future<AuthUser> signInWithGoogle({required String schoolId}) async => _at(schoolId);

  @override
  Future<void> sendPasswordReset(String email) async {}

  @override
  Future<void> signOut() async {}
}
