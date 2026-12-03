import 'package:flutter/foundation.dart';
import 'package:school_sync/school_sync.dart';
import '../../../config/app_config.dart';
import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' as fb;
import 'package:google_sign_in/google_sign_in.dart';
import '../../../utils/services/firebase/firebase_auth_service.dart';
import '../../../utils/services/firebase/firestore_data_store.dart';
import '../../../utils/services/firebase/push_notification_service.dart';
import '../../../utils/services/firebase/store_adapters.dart';
import '../models/auth_models.dart';
import 'auth_repository_interface.dart';

/// The sign-in refusal for an account of another school than the one picked on the login page.
String otherSchoolMessage(String? schoolName) =>
    'This account is not registered at ${schoolName ?? 'the school you picked'}. Pick the right school and try again.';

/// Firebase Auth (email + password, or Google) to the school picked on the login page. After sign-in `users/{uid}`
/// gives `schoolId`, `staffId` and `role` (DATA_CONTRACT §1): only teachers of the picked school may use this app,
/// anything else is signed out again with the reason. Then the [FirestoreDataStore] is started for that school.
class FirebaseAuthRepository implements IAuthRepository {
  FirebaseAuthRepository(
    this._auth,
    this._store, {
    FirebaseFirestore? firestore,
    PushNotificationService? push,
    String? Function(String schoolId)? schoolName,
  })  : _fs = firestore,
        _push = push, // ignore: prefer_initializing_formals (named private parameters are not allowed)
        _schoolName = schoolName; // ignore: prefer_initializing_formals
  final FirebaseAuthService _auth;
  final FirestoreDataStore _store;
  final PushNotificationService? _push;

  /// The picked school's name for the "not registered at" message (the school directory remembers it).
  final String? Function(String schoolId)? _schoolName;
  FirebaseFirestore? _fs;
  AuthUser? _user;

  FirebaseFirestore get _db => _fs ??= FirebaseFirestore.instance;

  @override
  AuthUser? get currentUser => _user;

  @override
  Future<AuthUser?> restoreSession() async {
    try {
      final u = await _auth.authStateChanges.first.timeout(const Duration(seconds: 6));
      if (u == null) return null;
      return await _resolve(u);
    } on AuthFailure {
      return null;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<AuthUser> signIn({required String schoolId, required String email, required String password}) async {
    try {
      final cred = await _auth.signInWithEmailAndPassword(email.trim(), password);
      return await _resolve(cred.user!, schoolId: schoolId);
    } on fb.FirebaseAuthException catch (e) {
      throw AuthFailure(authMessage(e.code));
    } on FirebaseException catch (e) {
      throw AuthFailure(
        e.code == 'permission-denied'
            ? 'This account is not set up for the teacher app. Contact the school admin.'
            : 'Could not load your school profile (${e.code}).',
      );
    }
  }

  @override
  Future<AuthUser> signInWithGoogle({required String schoolId}) async {
    final fb.UserCredential cred;
    try {
      cred = await _auth.signInWithGoogle();
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) throw const AuthCancelled();
      throw AuthFailure('Google sign-in failed (${e.code.name}). Please try again.');
    } on fb.FirebaseAuthException catch (e) {
      if (e.code == 'popup-closed-by-user' || e.code == 'cancelled-popup-request') throw const AuthCancelled();
      throw AuthFailure(authMessage(e.code));
    }
    final u = cred.user!;
    // Google signs into the account the admin created for this email (same uid), so users/{uid} already exists.
    // A brand-new account means the email was never registered by the school: remove it again.
    if (cred.additionalUserInfo?.isNewUser == true &&
        !(await _db.doc('users/${u.uid}').get().then((s) => s.exists, onError: (_) => false))) {
      await u.delete().catchError((_) {});
      await _auth.signOut();
      throw AuthFailure(
        '${u.email ?? 'This Google account'} is not registered as a teacher. Ask the school admin to add this email, or sign in with your school email.',
      );
    }
    try {
      return await _resolve(u, schoolId: schoolId);
    } on FirebaseException catch (e) {
      throw AuthFailure(
        e.code == 'permission-denied'
            ? 'This account is not set up for the teacher app. Contact the school admin.'
            : 'Could not load your school profile (${e.code}).',
      );
    }
  }

  /// Why `users/{uid}` ([data], null when the document is missing) may not use this app, or null when it may:
  /// it must be a teacher with a staff profile and, when signing in ([schoolId] given), of that school.
  static AuthFailure? refusal(Map<String, dynamic>? data, {String? schoolId, String? schoolName}) {
    if (data == null || data['schoolId'] == null) {
      return const AuthFailure('This account is not linked to a school. Ask the school admin to add you as a teacher.');
    }
    if (data['role'] != 'teacher') {
      return AuthFailure(
        'This app is for teachers. This account is registered as ${data['role'] == 'admin' ? 'an administrator' : 'a ${data['role']}'}.',
      );
    }
    if (schoolId != null && '${data['schoolId']}' != schoolId) return AuthFailure(otherSchoolMessage(schoolName));
    if ('${data['staffId'] ?? ''}'.isEmpty) {
      return const AuthFailure('Your account has no staff profile yet. Ask the school admin to finish setting it up.');
    }
    return null;
  }

  /// Loads `users/{uid}` and starts the session; [schoolId] (sign-in) must match the account's school.
  Future<AuthUser> _resolve(fb.User u, {String? schoolId}) async {
    final snap = await _db.doc('users/${u.uid}').get();
    final d = snap.exists ? snap.data() : null;
    final refused = refusal(d, schoolId: schoolId, schoolName: schoolId == null ? null : _schoolName?.call(schoolId));
    if (refused != null) {
      await _auth.signOut();
      throw refused;
    }
    final staffId = '${d!['staffId']}';
    final user = AuthUser(
      uid: u.uid,
      email: u.email ?? '${d['email'] ?? ''}',
      name: '${d['name'] ?? ''}',
      schoolId: '${d['schoolId']}',
      staffId: staffId,
    );
    final mobile = MobileSchoolClient(
      auth: fb.FirebaseAuth.instance,
      db: _db,
      emulator: AppConfig.useEmulator,
      emulatorHost: AppConfig.emulatorHost,
      emulatorUsb: AppConfig.emulatorUsb,
    );
    final policy = await _db.doc('schools/${user.schoolId}/school/mobile').get();
    if (!policy.exists) await mobile.call('getMobileSchoolContext');
    unawaited(mobile.call('getMobileSchoolContext', {'refreshAttendance': true}).then<void>((_) {}, onError: (Object error) {
      debugPrint('School settings refresh failed: $error');
    }));
    _user = user;
    _store.start(AdapterContext(schoolId: user.schoolId, staffId: staffId, authUid: user.uid));
    // asks for notification permission and registers this device's FCM token (in the background)
    unawaited(_push?.start(user.uid));
    return user;
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    try {
      await _auth.sendPasswordResetEmail(email.trim());
    } on fb.FirebaseAuthException catch (e) {
      // do not reveal whether an address has an account
      if (e.code == 'user-not-found') return;
      throw AuthFailure(authMessage(e.code));
    }
  }

  @override
  Future<void> signOut() async {
    await _push?.stop();
    _store.stop();
    _user = null;
    await _auth.signOut();
  }
}
