import 'dart:async';
import 'package:firebase_auth/firebase_auth.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/push_notification_service.dart';
import '../../../utils/services/firebase/staff_session.dart';
import '../../institutions/models/institution.dart';
import '../models/auth_models.dart';
import 'auth_repository_interface.dart';

/// Email login the school office created (data contract section 1): the member sets the password from the invite email.
/// Sign-in is to the school picked on the sign-in screen: `users/{uid}.schoolId` must be that school, otherwise the
/// login is signed out again with the reason.
class FirebaseAuthRepository implements IAuthRepository {
  FirebaseAuthRepository(this._session, [this._push]);
  final StaffSession _session;
  final PushNotificationService? _push;

  @override
  Future<StaffUser> signIn({required Institution school, required String email, required String password}) async {
    try {
      await _session.auth.signInWithEmailAndPassword(email: email.trim(), password: password);
    } on FirebaseAuthException catch (e) {
      throw AppException(message: authMessage(e), statusCode: 401);
    }
    return _loadOrSignOut(school: school);
  }

  /// Loads the session ([StaffSession.load]); signs out again when the login is refused (other app, other school,
  /// incomplete profile) or cannot be read. A restored session ([school] null) skips the school check.
  Future<StaffUser> _loadOrSignOut({Institution? school}) async {
    try {
      final u = await _session.load(school: school);
      // notifications are optional: register this device's token in the background
      if (_push != null) unawaited(_push.start(u.uid));
      return u;
    } catch (e) {
      _session.clear();
      await _session.auth.signOut();
      if (e is AppException) rethrow;
      throw AppException(message: 'Could not load your account. Check your connection and try again.');
    }
  }

  @override
  Future<StaffUser?> restore() async {
    // the saved session is restored asynchronously: wait for Firebase Auth's first state before deciding
    final user = _session.auth.currentUser ?? await _session.auth.authStateChanges().first.timeout(const Duration(seconds: 10), onTimeout: () => null);
    if (user == null) return null;
    try {
      return await _loadOrSignOut();
    } on AppException {
      return null;
    }
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    if (AuthValidators.email(email) != null) throw AppException(message: 'Enter a valid email address.');
    try {
      await _session.auth.sendPasswordResetEmail(email: email.trim());
    } on FirebaseAuthException catch (e) {
      throw AppException(message: authMessage(e));
    }
  }

  @override
  Future<void> signOut() async {
    // the token doc can only be deleted while still signed in
    await _push?.stop();
    await _session.auth.signOut();
    _session.clear();
  }

  static String authMessage(FirebaseAuthException e) => switch (e.code) {
    'invalid-credential' || 'wrong-password' || 'user-not-found' || 'invalid-email' => 'Incorrect email or password.',
    'user-disabled' => 'This login has been disabled. Contact the school office.',
    'too-many-requests' => 'Too many attempts. Try again in a few minutes.',
    'network-request-failed' => 'No internet connection. Check your network and try again.',
    _ => e.message ?? 'Sign-in failed.',
  };
}
