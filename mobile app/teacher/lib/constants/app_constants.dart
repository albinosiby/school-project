class AppConstants {
  AppConstants._();

  static const String appName = 'Edvio Teacher';

  // Timeouts
  static const Duration connectionTimeout = Duration(seconds: 30);
  static const Duration receiveTimeout = Duration(seconds: 30);

  // Storage keys
  static const String tokenKey = 'auth_token';
  static const String refreshTokenKey = 'refresh_token';
  static const String themeKey = 'app_theme';
  static const String onboardingKey = 'onboarding_complete';
  static const String localDbKey = 'teacher_app_db_v2';
  /// Sign-in: the school directory saved for the next start, and the school the teacher chose (JSON).
  static const String institutionsCacheKey = 'institutions_cache';
  static const String chosenInstitutionKey = 'chosen_institution';

  // Responsive design frame (Figma Teacher App frames are 390x844)
  static const double designWidth = 390;
  static const double designHeight = 844;
}
