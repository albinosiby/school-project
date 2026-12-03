import 'dart:async';
import 'package:firebase_auth/firebase_auth.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/crew_session.dart';
import '../../../utils/services/firebase/push_notification_service.dart';
import '../models/auth_models.dart';
import 'auth_repository_interface.dart';

/// Email login the transport office created (data contract 14.1): the driver sets the password from the invite email.
/// After Firebase accepts the password, `users/{uid}` must belong to the school picked on sign-in and be a driver
/// login: bus helpers (`role: attendant`) are refused and signed out (they use the Edvio Staff app), and so is a login
/// of another school. After a driver signs in (or the session is restored) the device registers for push; it
/// unregisters before sign-out.
class FirebaseAuthRepository implements IAuthRepository {
  FirebaseAuthRepository(this._session, [this._push]);
  final CrewSession _session;
  final IPushNotificationService? _push;

  /// Only a loaded (accepted) driver gets push: notifications are optional, so this runs in the background.
  CrewUser _withPush(CrewUser u) {
    if (_push != null) unawaited(_push.start(_session.uid));
    return u;
  }

  @override
  Future<CrewUser> signIn(String email, String password, {required String schoolId, required String schoolName}) async {
    try {
      await _session.auth.signInWithEmailAndPassword(email: email.trim(), password: password);
    } on FirebaseAuthException catch (e) {
      throw AppException(message: authMessage(e), statusCode: 401);
    }
    try {
      return _withPush(await _session.load(schoolId: schoolId, schoolName: schoolName));
    } catch (_) {
      // e.g. a bus helper's login or another school's: never keep a session the app refuses
      await signOut();
      rethrow;
    }
  }

  @override
  Future<CrewUser?> restore() async {
    // the saved session is restored asynchronously: wait for Firebase Auth's first state before deciding
    final user = _session.auth.currentUser ??
        await _session.auth.authStateChanges().first.timeout(const Duration(seconds: 10), onTimeout: () => null);
    if (user == null) return null;
    try {
      return _withPush(await _session.load());
    } on AppException {
      // not a driver login (e.g. a bus helper, who now uses the Edvio Staff app): sign out and say why
      await signOut();
      rethrow;
    }
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    if (!email.contains('@')) throw AppException(message: 'Enter a valid email address.');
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
    'user-disabled' => 'This login has been disabled. Contact the transport office.',
    'too-many-requests' => 'Too many attempts. Try again in a few minutes.',
    'network-request-failed' => 'No internet connection. Check your network and try again.',
    _ => e.message ?? 'Sign-in failed.',
  };
}
