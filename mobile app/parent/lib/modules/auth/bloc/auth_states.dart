import 'package:equatable/equatable.dart';
import '../../family/models/family_models.dart';
import '../models/auth_models.dart';

/// unknown (restoring) -> unauthenticated -> authenticating -> authenticated.
enum AuthStatus { unknown, unauthenticated, authenticating, authenticated }

class AuthState extends Equatable {
  const AuthState({
    this.status = AuthStatus.unknown,
    this.guardian,
    this.error,
    this.method,
    this.resetSending = false,
    this.resetSentTo,
  });
  final AuthStatus status;
  final Guardian? guardian;
  final String? error;

  /// How the session was started (null when restored).
  final SignInMethod? method;

  /// A password reset email is being sent.
  final bool resetSending;

  /// The address a reset email was just sent to (shown as a confirmation).
  final String? resetSentTo;

  bool get isAuthenticated => status == AuthStatus.authenticated;
  bool get busy => status == AuthStatus.authenticating;

  @override
  List<Object?> get props => [status, guardian, error, method, resetSending, resetSentTo];
}
