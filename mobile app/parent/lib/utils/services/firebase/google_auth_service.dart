import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';

/// Web builds need the OAuth web client id: `--dart-define=GOOGLE_WEB_CLIENT_ID=...apps.googleusercontent.com`.
/// Android and iOS read theirs from the Firebase config files.
const _webClientId = String.fromEnvironment('GOOGLE_WEB_CLIENT_ID');

/// `GoogleSignIn.instance.initialize` may run only once per app; every Google feature awaits this.
Future<void>? _googleInit;
Future<void> ensureGoogleSignIn() => _googleInit ??= GoogleSignIn.instance.initialize(
      clientId: kIsWeb && _webClientId.isNotEmpty ? _webClientId : null,
      // the ID token must be issued for the project's web client: the signInParentWithGoogle function checks it
      serverClientId: kIsWeb ? null : googleServerClientId,
    );

/// The Firebase project's OAuth web client (google-services.json, client_type 3).
const googleServerClientId = '845227645501-f4fn13hv8td5g1h22nhnqaegbo7r8af0.apps.googleusercontent.com';

/// A Firebase sign-in with Google. [isNewUser]: Firebase created the account just now (the email was never registered).
typedef GoogleSignInResult = ({User user, bool isNewUser});

/// Google account picker -> Firebase credential (same flow as the teacher app's FirebaseAuthService).
class GoogleAuthService {
  bool _used = false;

  /// Throws [GoogleSignInException] (code `canceled` when the picker was closed) or [FirebaseAuthException].
  Future<GoogleSignInResult> signIn(FirebaseAuth auth) async {
    final UserCredential cred;
    if (kIsWeb) {
      cred = await auth.signInWithPopup(GoogleAuthProvider()..setCustomParameters({'prompt': 'select_account'}));
    } else {
      await ensureGoogleSignIn();
      _used = true;
      final account = await GoogleSignIn.instance.authenticate();
      cred = await auth.signInWithCredential(GoogleAuthProvider.credential(idToken: account.authentication.idToken));
    }
    return (user: cred.user!, isNewUser: cred.additionalUserInfo?.isNewUser == true);
  }

  /// The Google ID token of the account the parent picks, without a Firebase sign-in (parent logins are school-issued:
  /// the signInParentWithGoogle function turns a registered email into the parent's own session).
  /// Throws [GoogleSignInException] (code `canceled` when the picker was closed) or [FirebaseAuthException] (web).
  Future<String> idToken(FirebaseAuth auth) async {
    if (kIsWeb) {
      final cred = await auth.signInWithPopup(GoogleAuthProvider()..setCustomParameters({'prompt': 'select_account'}));
      final token = (cred.credential as OAuthCredential?)?.idToken ?? '';
      // the popup signs into a Google identity of its own: drop it again
      if (cred.additionalUserInfo?.isNewUser == true) await cred.user?.delete().catchError((_) {});
      await auth.signOut();
      return token;
    }
    await ensureGoogleSignIn();
    _used = true;
    final account = await GoogleSignIn.instance.authenticate();
    return account.authentication.idToken ?? '';
  }

  /// Forgets the Google account so the next sign-in shows the picker again. [wasGoogle]: the Firebase session came from
  /// Google (e.g. restored after a restart, when this service has not signed in yet).
  Future<void> signOut({bool wasGoogle = false}) async {
    if (kIsWeb || !(_used || wasGoogle)) return;
    _used = false;
    try {
      await ensureGoogleSignIn();
      await GoogleSignIn.instance.signOut();
    } catch (_) {
      // nothing to forget, or Google Play services unavailable: the Firebase sign-out still happens
    }
  }
}
