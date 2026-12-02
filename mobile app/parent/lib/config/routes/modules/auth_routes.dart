import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../di/injection.dart';
import '../../../modules/auth/screens/login_screen.dart';
import '../../../modules/family/screens/select_child_screen.dart';
import '../../../modules/institutions/bloc/institution_bloc.dart';
import '../routes.dart';

/// Public sign-in route (search the school and sign in to it on one page) + child selection (signed in).
final List<RouteBase> authRoutes = [
  GoRoute(
    path: RoutePaths.login,
    builder: (_, _) => BlocProvider(
      create: (_) => getIt<InstitutionBloc>()..add(const InstitutionsRequested()),
      child: const LoginScreen(),
    ),
  ),
  GoRoute(
    path: RoutePaths.selectChild,
    builder: (_, state) => SelectChildScreen(switching: state.uri.queryParameters['switch'] == '1'),
  ),
];
