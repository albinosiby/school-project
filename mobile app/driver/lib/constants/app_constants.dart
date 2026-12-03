class AppConstants {
  AppConstants._();

  static const String appName = 'Edvio Driver';

  // Storage keys (local backend session)
  static const String sessionKey = 'driver_session_crew';
  /// Sign-in: the school directory saved for the next start, and the school the driver chose (JSON).
  static const String institutionsCacheKey = 'institutions_cache';
  static const String chosenInstitutionKey = 'chosen_institution';

  // Responsive design frame (Figma "Driver App" 402 x 874)
  static const double designWidth = 402;
  static const double designHeight = 874;

  /// Default crew check-in deadline when `tr_settings/policy.checkInBy` is missing (contract 14.5).
  static const String defaultCheckInBy = '06:30';

  /// Shown when a bus helper (`users.role == attendant`) signs in: helpers moved to the Edvio Staff app.
  static const String helperUsesStaffApp = 'Bus helpers now use the Edvio Staff app. Install it and sign in with the same email.';

  /// Shown when the login's `users.schoolId` is not the school picked on sign-in.
  static String notAtSchool(String school) =>
      'This account is not registered at $school. Pick the right school and try again.';
}
