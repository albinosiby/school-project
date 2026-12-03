class AppConstants {
  AppConstants._();

  static const String appName = 'Edvio Staff';

  // Storage keys (local backend session)
  static const String sessionKey = 'staff_session_uid';

  // Storage keys (sign-in school: the public directory's last list and the school picked last time)
  static const String institutionsCacheKey = 'institutions_cache';
  static const String chosenInstitutionKey = 'chosen_institution';

  // Responsive design frame (Figma 402 x 874, shared with the parent and teacher apps)
  static const double designWidth = 402;
  static const double designHeight = 874;

  /// Office check-in deadline when `set_leave_policy/policy.checkInBy` is missing (contract 12.1).
  static const String defaultStaffCheckInBy = '08:15';

  /// Bus crew check-in deadline when `tr_settings/policy.checkInBy` is missing (contract 14.5).
  static const String defaultCrewCheckInBy = '06:30';
}
