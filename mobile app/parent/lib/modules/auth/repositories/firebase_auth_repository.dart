import 'dart:async';
import 'dart:convert';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;
import '../../../config/app_config.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/mixins/validation_mixins.dart';
import '../../../utils/services/firebase/google_auth_service.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../../../utils/services/firebase/push_service.dart';
import '../../family/models/family_models.dart';
import 'auth_repository_interface.dart';

/// Signs a parent in to the school chosen on "Choose your school" (data contract §13.1).
///
/// - Email + password: Firebase Auth email/password first. Passwords the school issued (6-digit, stored in
///   `parent_credentials`) are not Firebase Auth passwords: when Firebase rejects the credentials, the `signInParent`
///   function checks them and returns a custom token (carrying `parentCredentialVersion`).
/// - Google: the account picker's ID token goes to the `signInParentWithGoogle` function, which returns the custom token
///   of the parent login registered for that email at the chosen school (nothing is created for other emails).
///
/// Every sign-in then reads `users/{uid}`: `role` must be `parent` and `schoolId` the chosen school, otherwise the
/// session is signed out again.
class FirebaseAuthRepository with ValidationMixin implements IAuthRepository {
  FirebaseAuthRepository(
    this._session,
    this._push, {
    GoogleAuthService? google,
    Future<String> Function(String email, String password)? schoolToken,
    Future<String> Function(String idToken, String schoolId)? googleToken,
  }) : _google = google ?? GoogleAuthService(),
       _schoolToken = schoolToken, // ignore: prefer_initializing_formals
       _googleToken = googleToken; // ignore: prefer_initializing_formals
  final ParentSession _session;
  final ParentPushService _push;
  final GoogleAuthService _google;
  final Future<String> Function(String email, String password)? _schoolToken;
  final Future<String> Function(String idToken, String schoolId)? _googleToken;

  /// Firebase Auth codes that mean "not this email/password": the school-issued password is tried next.
  static const _credentialRejected = {
    'invalid-credential',
    'wrong-password',
    'user-not-found',
    'invalid-login-credentials',
  };

  static AppException otherSchool() => AppException(
    message: 'This account belongs to a different school. Choose the right school and try again.',
    statusCode: 403,
  );

  static AppException notParent() => AppException(
    message: "This account is not a parent login. Ask the school office to add your email to your child's record.",
    statusCode: 403,
  );

  @override
  Future<Guardian> signInWithEmail({required String schoolId, required String email, required String password}) async {
    final address = email.trim();
    try {
      await _session.auth.signInWithEmailAndPassword(email: address, password: password);
    } on FirebaseAuthException catch (e) {
      if (!_credentialRejected.contains(e.code)) throw AppException(message: authMessage(e), statusCode: 401);
      final token = await (_schoolToken ?? _signInToken)(address, password);
      try {
        await _session.auth.signInWithCustomToken(token);
      } on FirebaseAuthException catch (e) {
        throw AppException(message: authMessage(e), statusCode: 401);
      }
    }
    return _finishSignIn(schoolId);
  }

  @override
  Future<Guardian?> signInWithGoogle({required String schoolId}) async {
    final String idToken;
    try {
      idToken = await _google.idToken(_session.auth);
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return null;
      throw AppException(message: 'Google sign-in failed (${e.code.name}). Please try again.');
    } on FirebaseAuthException catch (e) {
      if (e.code == 'popup-closed-by-user' || e.code == 'cancelled-popup-request') return null;
      throw AppException(message: authMessage(e), statusCode: 401);
    }
    if (idToken.isEmpty) throw AppException(message: 'Google sign-in failed. Please try again.');
    // parent logins are school-issued: the function checks the Google email against the school's parent logins and
    // returns the parent's own custom token (nothing is created for an unregistered email)
    final token = await (_googleToken ?? _googleSignInToken)(idToken, schoolId);
    try {
      await _session.auth.signInWithCustomToken(token);
    } on FirebaseAuthException catch (e) {
      throw AppException(message: authMessage(e), statusCode: 401);
    }
    return _finishSignIn(schoolId);
  }

  /// Checks `users/{uid}` (parent of [schoolId]) and loads the guardian; signs out again when anything is wrong.
  Future<Guardian> _finishSignIn(String schoolId) async {
    Map<String, dynamic>? user;
    try {
      user = (await _session.userDoc.get()).data();
    } on FirebaseException catch (e) {
      await logout();
      if (e.code == 'permission-denied') throw notParent();
      throw AppException(message: 'Could not load your account. Check your connection and try again.');
    }
    if (user == null || user['role'] != 'parent') {
      await logout();
      throw notParent();
    }
    if ('${user['schoolId'] ?? ''}' != schoolId) {
      await logout();
      throw otherSchool();
    }
    try {
      return await _guardian();
    } catch (_) {
      await logout();
      rethrow;
    }
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    final address = email.trim();
    final invalid = validateEmail(address);
    if (invalid != null) throw AppException(message: '$invalid.');
    try {
      await _session.auth.sendPasswordResetEmail(email: address);
    } on FirebaseAuthException catch (e) {
      throw AppException(
        message: switch (e.code) {
          'invalid-email' => 'Enter a valid email address.',
          'user-not-found' =>
            'No password login was found for this email. If your school gave you a password, ask the school office for a new one.',
          _ => authMessage(e),
        },
      );
    }
  }

  Future<String> _signInToken(String email, String password) =>
      _tokenCall('signInParent', {'email': email, 'password': password});

  Future<String> _googleSignInToken(String idToken, String schoolId) =>
      _tokenCall('signInParentWithGoogle', {'idToken': idToken, 'schoolId': schoolId});

  /// Calls a sign-in function (no Firebase session yet, so plain callable-protocol HTTP) and returns its custom token.
  Future<String> _tokenCall(String function, Map<String, dynamic> data) async {
    const region = 'asia-south1';
    final project = _session.auth.app.options.projectId;
    final host = AppConfig.emulatorHost;
    final useAndroidHost =
        !kIsWeb &&
        defaultTargetPlatform == TargetPlatform.android &&
        !AppConfig.emulatorUsb &&
        (host == 'localhost' || host == '127.0.0.1');
    final url = AppConfig.useEmulator
        ? Uri(scheme: 'http', host: useAndroidHost ? '10.0.2.2' : host, port: 5001, path: '/$project/$region/$function')
        : Uri.https('$region-$project.cloudfunctions.net', '/$function');

    http.Response response;
    try {
      response = await http
          .post(url, headers: {'Content-Type': 'application/json'}, body: jsonEncode({'data': data}))
          .timeout(const Duration(seconds: 35));
    } on TimeoutException {
      throw AppException(message: 'Sign-in timed out. Try again.');
    } on http.ClientException {
      throw AppException(message: 'Could not reach the school account service. Check your connection and try again.');
    }
    if (function != 'signInParent' && response.statusCode != 200) {
      // the Google function explains itself (not registered, other school, disabled…)
      String? message;
      try {
        final body = jsonDecode(response.body);
        final error = body is Map ? body['error'] : null;
        message = error is Map ? error['message'] as String? : null;
      } on FormatException {
        message = null;
      }
      throw AppException(
        message: message ?? 'Could not sign in with Google. Try again or contact your school.',
        statusCode: response.statusCode,
      );
    }
    if (response.statusCode == 401) {
      throw AppException(
        message: 'Incorrect email or password. Ask your school if you need a replacement.',
        statusCode: 401,
      );
    }
    if (response.statusCode == 429) {
      throw AppException(message: 'Too many attempts. Try again later or contact your school.');
    }
    if (response.statusCode == 200) {
      try {
        final body = jsonDecode(response.body);
        final result = body is Map ? body['result'] : null;
        final token = result is Map ? result['token'] : null;
        if (token is String && token.isNotEmpty) return token;
      } on FormatException {
        // A malformed response is treated as an unavailable sign-in service.
      }
    }
    throw AppException(message: 'Could not sign in. Try again or contact your school.');
  }

  @override
  Future<Guardian?> currentGuardian() async {
    // the saved session is restored asynchronously: wait for Firebase Auth's first state before deciding
    final user =
        _session.auth.currentUser ??
        await _session.auth.authStateChanges().first.timeout(const Duration(seconds: 10), onTimeout: () => null);
    if (user == null) return null;
    // a revoked or expired login (password reset by the office, INVALID_REFRESH_TOKEN…) keeps `currentUser` but every
    // Firestore read then fails: check the token first and sign out when Firebase rejects it. Offline is not a rejection.
    try {
      await user.getIdToken(true).timeout(const Duration(seconds: 10));
    } on FirebaseAuthException catch (e) {
      if (e.code != 'network-request-failed') {
        await logout();
        return null;
      }
    } on TimeoutException {
      // no answer (slow or no network): keep the session and let the cached data load
    }
    try {
      return await _guardian().timeout(const Duration(seconds: 20));
    } on AppException {
      await logout();
      return null;
    } on FirebaseException catch (e) {
      if (e.code != 'permission-denied') rethrow;
      await logout();
      return null;
    }
  }

  @override
  Future<void> logout() async {
    final wasGoogle = _session.auth.currentUser?.providerData.any((p) => p.providerId == 'google.com') ?? false;
    await _push.stop();
    await _google.signOut(wasGoogle: wasGoogle);
    await _session.auth.signOut();
    _session.clear();
  }

  Future<Guardian> _guardian() async {
    final u = await _session.load();
    final first = _session.studentIds.isEmpty
        ? const <String, dynamic>{}
        : await _session.student(_session.studentIds.first);
    await _push.start(_session.uid, credentialVersion: u['parentCredentialVersion'] as String?);
    return Guardian(
      id: _session.uid,
      name: '${u['name'] ?? first['guardian'] ?? ''}',
      email: '${u['email'] ?? _session.auth.currentUser?.email ?? ''}',
      phone: '${u['phone'] ?? first['phone'] ?? ''}',
      relation: '${first['relation'] ?? 'Parent'}',
    );
  }

  static String authMessage(FirebaseAuthException e) => switch (e.code) {
    'invalid-credential' ||
    'invalid-login-credentials' ||
    'wrong-password' ||
    'user-not-found' ||
    'invalid-email' => 'Incorrect email or password.',
    'user-disabled' => 'This login has been disabled. Contact the school office.',
    'too-many-requests' => 'Too many attempts. Try again in a few minutes.',
    'network-request-failed' => 'No internet connection. Check your network and try again.',
    'account-exists-with-different-credential' =>
      'This email already signs in another way. Use your email and password.',
    'operation-not-allowed' => 'This sign-in method is not enabled for your school yet. Use your email and password.',
    _ => 'Sign-in failed. Please try again.',
  };
}
