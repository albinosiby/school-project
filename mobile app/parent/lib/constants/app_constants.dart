class AppConstants {
  AppConstants._();

  static const String appName = 'Edvio Parent';
  static const String schoolName = 'Greenfield International School';

  // Storage keys
  static const String sessionKey = 'parent_session_guardian';
  static const String themeKey = 'app_theme';
  static const String onboardingKey = 'onboarding_complete';
  static const String selectedChildKey = 'selected_child';
  /// Sign-in: the school directory saved for the next start, and the school the parent chose (JSON).
  static const String institutionsCacheKey = 'institutions_cache';
  static const String chosenInstitutionKey = 'chosen_institution';

  // Responsive design frame (Figma "Parent App ( 402 * 874)")
  static const double designWidth = 402;
  static const double designHeight = 874;

  /// Live-class join window (docs/DATA_CONTRACT.md section 6): Join opens this long before the start.
  static const Duration joinLeadTime = Duration(minutes: 10);
}
