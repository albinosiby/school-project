import 'package:equatable/equatable.dart';

sealed class AuthEvent extends Equatable {
  const AuthEvent();
  @override
  List<Object?> get props => [];
}

/// App start: restore the persisted session.
class AuthStarted extends AuthEvent {
  const AuthStarted();
}

/// Sign in to [schoolId] (the school picked on the login page) with email + password.
class AuthSignInRequested extends AuthEvent {
  const AuthSignInRequested({required this.schoolId, required this.email, required this.password});
  final String schoolId, email, password;
  @override
  bool get stringify => false;
  @override
  List<Object?> get props => [schoolId, email, password];
}

/// "Continue with Google" on the login page: sign in to [schoolId].
class AuthGoogleSignInRequested extends AuthEvent {
  const AuthGoogleSignInRequested(this.schoolId);
  final String schoolId;
  @override
  List<Object?> get props => [schoolId];
}

class AuthPasswordResetRequested extends AuthEvent {
  const AuthPasswordResetRequested(this.email);
  final String email;
  @override
  List<Object?> get props => [email];
}

class AuthSignOutRequested extends AuthEvent {
  const AuthSignOutRequested();
}

/// Clears the error / notice banner.
class AuthMessageCleared extends AuthEvent {
  const AuthMessageCleared();
}
