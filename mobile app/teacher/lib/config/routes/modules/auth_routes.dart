import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../di/injection.dart';
import '../../../modules/auth/screens/forgot_password_screen.dart';
import '../../../modules/auth/screens/login_screen.dart';
import '../../../modules/institutions/bloc/institution_bloc.dart';
import '../routes.dart';

/// Sign-in (search the school and sign in to it on one page) and password reset.
final List<RouteBase> authRoutes = [
  GoRoute(
    path: RoutePaths.login,
    builder: (_, _) => BlocProvider(
      create: (_) => getIt<InstitutionBloc>()..add(const InstitutionsRequested()),
      child: const LoginScreen(),
    ),
  ),
  GoRoute(path: RoutePaths.forgotPassword, builder: (_, _) => const ForgotPasswordScreen()),
];
