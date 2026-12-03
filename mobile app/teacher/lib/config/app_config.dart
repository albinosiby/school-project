import 'dart:io' show Platform;
import 'package:flutter/foundation.dart' show kIsWeb;

/// Where the repositories read and write data.
/// - [BackendType.local]: on-device JSON database (the app works fully offline with seed data; `flutter test`, or `BACKEND=local`)
/// - [BackendType.rest]: REST API via Dio (endpoints in constants/api_path.dart)
/// - [BackendType.firebase] (default for `flutter run` / `flutter build`): Firestore / Firebase Auth / Storage
enum BackendType { local, rest, firebase }

class AppConfig {
  AppConfig._();

  /// Chosen once at start-up. `--dart-define=BACKEND=local|firebase|rest` wins; otherwise `flutter test` runs on
  /// the demo backend and every other build (`flutter run`, `flutter build apk|appbundle`) uses Firebase, so a phone or a
  /// Play Store bundle never silently gets demo data. Demo on a phone: `flutter run --dart-define=BACKEND=local`.
  static final BackendType backend = _resolve();
  static const String _env = String.fromEnvironment('BACKEND');
  static BackendType _resolve() {
    switch (_env) {
      case 'firebase':
        return BackendType.firebase;
      case 'local':
        return BackendType.local;
      case 'rest':
        return BackendType.rest;
    }
    return _underFlutterTest ? BackendType.local : BackendType.firebase;
  }

  /// `flutter test` sets FLUTTER_TEST in the process environment (the web has no process environment).
  static bool get _underFlutterTest => !kIsWeb && Platform.environment.containsKey('FLUTTER_TEST');

  /// "Create Google Meet" + Google Calendar in the live-class form (Meet REST API / Calendar API on the teacher's Google
  /// account). Off until the OAuth consent screen is set up; teachers paste a Meet link instead.
  /// Turn on with `--dart-define=GOOGLE_MEET=true`.
  static const bool googleMeetIntegration = bool.fromEnvironment('GOOGLE_MEET');

  /// BACKEND=firebase against the local Firebase emulators (test builds only): `--dart-define=EMULATOR=true`.
  static const bool useEmulator = bool.fromEnvironment('EMULATOR');
  static const String emulatorHost = String.fromEnvironment('EMULATOR_HOST', defaultValue: '127.0.0.1');
  static const String emulatorProject = String.fromEnvironment('EMULATOR_PROJECT', defaultValue: 'demo-school-e2e');

  /// A USB phone tunnelled with `adb reverse tcp:8080 tcp:8080` / `tcp:9099` / `tcp:9199`: keep 127.0.0.1 as is
  /// (`--dart-define=EMULATOR_USB=true`; FlutterFire otherwise rewrites it to 10.0.2.2, the Android emulator's route).
  static const bool emulatorUsb = bool.fromEnvironment('EMULATOR_USB');

  static bool get isLocal => backend == BackendType.local;
  static bool get isFirebase => backend == BackendType.firebase;
  static bool get isRest => backend == BackendType.rest;
}
