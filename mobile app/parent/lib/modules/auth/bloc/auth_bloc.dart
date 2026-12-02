import 'package:bloc_concurrency/bloc_concurrency.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/child_data_bloc.dart' show errorMessage;
import '../../family/models/family_models.dart' show Guardian;
import '../models/auth_models.dart';
import '../repositories/auth_repository_interface.dart';
import 'auth_events.dart';
import 'auth_states.dart';

export '../models/auth_models.dart';
export 'auth_events.dart';
export 'auth_states.dart';

/// Session + sign-in to the chosen school (email + password or Google) + password reset.
class AuthBloc extends Bloc<AuthEvent, AuthState> {
  AuthBloc(this._repo) : super(const AuthState()) {
    on<AuthStarted>((event, emit) async {
      // never leave the app on its splash: a failed session restore shows the sign-in page
      Guardian? g;
      try {
        g = await _repo.currentGuardian();
      } catch (_) {
        g = null;
      }
      emit(
        g == null
            ? const AuthState(status: AuthStatus.unauthenticated)
            : AuthState(status: AuthStatus.authenticated, guardian: g),
      );
    });
    on<EmailSignInRequested>(
      (e, emit) => _signIn(
        emit,
        SignInMethod.email,
        () => _repo.signInWithEmail(schoolId: e.schoolId, email: e.email, password: e.password),
      ),
      transformer: droppable(),
    );
    on<GoogleSignInRequested>(
      (e, emit) => _signIn(emit, SignInMethod.google, () => _repo.signInWithGoogle(schoolId: e.schoolId)),
      transformer: droppable(),
    );
    on<PasswordResetRequested>((e, emit) async {
      if (state.busy) return;
      emit(AuthState(status: state.status, resetSending: true));
      try {
        await _repo.sendPasswordReset(e.email);
        emit(AuthState(status: state.status, resetSentTo: e.email.trim()));
      } catch (err) {
        emit(AuthState(status: state.status, error: errorMessage(err)));
      }
    }, transformer: droppable());
    on<AuthMessageCleared>((event, emit) {
      if (state.isAuthenticated || state.busy) return;
      emit(AuthState(status: state.status));
    });
    on<LogoutRequested>((event, emit) async {
      await _repo.logout();
      emit(const AuthState(status: AuthStatus.unauthenticated));
    });
  }

  final IAuthRepository _repo;

  Future<void> _signIn(Emitter<AuthState> emit, SignInMethod method, Future<Guardian?> Function() signIn) async {
    if (state.isAuthenticated) return;
    emit(const AuthState(status: AuthStatus.authenticating));
    try {
      final g = await signIn();
      emit(
        g ==
                null // Google picker cancelled: back to the form, no message
            ? const AuthState(status: AuthStatus.unauthenticated)
            : AuthState(status: AuthStatus.authenticated, guardian: g, method: method),
      );
    } catch (e) {
      emit(AuthState(status: AuthStatus.unauthenticated, error: errorMessage(e)));
    }
  }
}
