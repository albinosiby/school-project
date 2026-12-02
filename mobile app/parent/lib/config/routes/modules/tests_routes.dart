import 'package:go_router/go_router.dart';
import '../../../modules/tests/screens/test_detail_screen.dart';
import '../../../modules/tests/screens/tests_screen.dart';
import '../routes.dart';

/// Pushed routes of the online tests module (list, then a test by id).
final List<RouteBase> testsRoutes = [
  GoRoute(path: RoutePaths.tests, builder: (_, _) => const TestsScreen()),
  GoRoute(
    path: RoutePaths.testDetail,
    builder: (_, s) => TestDetailScreen(id: s.pathParameters['id']!),
  ),
];
