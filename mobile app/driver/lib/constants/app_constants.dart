class AppConstants {
  AppConstants._();

  static const String appName = 'Edvio Driver';

  // Storage keys (local backend session)
  static const String sessionKey = 'driver_session_crew';

  // Responsive design frame (Figma "Driver App" 402 x 874)
  static const double designWidth = 402;
  static const double designHeight = 874;

  /// Default crew check-in deadline when `tr_settings/policy.checkInBy` is missing (contract 14.5).
  static const String defaultCheckInBy = '06:30';

  /// Shown when a bus helper (`users.role == attendant`) signs in: helpers moved to the Edvio Staff app.
  static const String helperUsesStaffApp = 'Bus helpers now use the Edvio Staff app. Install it and sign in with the same email.';
}
