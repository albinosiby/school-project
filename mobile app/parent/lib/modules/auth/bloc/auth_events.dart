import 'package:equatable/equatable.dart';

sealed class AuthEvent extends Equatable {
  const AuthEvent();
  @override
  List<Object?> get props => [];
}

/// Restore a saved session on app start.
class AuthStarted extends AuthEvent {
  const AuthStarted();
}

/// Sign in to [schoolId] with email + password.
class EmailSignInRequested extends AuthEvent {
  const EmailSignInRequested({required this.schoolId, required this.email, required this.password});
  final String schoolId, email, password;
  @override
  bool get stringify => false;
  @override
  List<Object?> get props => [schoolId, email, password];
}

/// Sign in to [schoolId] with Google.
class GoogleSignInRequested extends AuthEvent {
  const GoogleSignInRequested(this.schoolId);
  final String schoolId;
  @override
  List<Object?> get props => [schoolId];
}

/// "Forgot password?": email a reset link to [email].
class PasswordResetRequested extends AuthEvent {
  const PasswordResetRequested(this.email);
  final String email;
  @override
  List<Object?> get props => [email];
}

/// Hide the sign-in error / reset confirmation (e.g. after changing school).
class AuthMessageCleared extends AuthEvent {
  const AuthMessageCleared();
}

class LogoutRequested extends AuthEvent {
  const LogoutRequested();
}
