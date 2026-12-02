import 'package:go_router/go_router.dart';
import '../../../modules/notices/screens/circular_detail_screen.dart';
import '../../../modules/notices/screens/circulars_screen.dart';
import '../routes.dart';

/// Pushed routes of the notices module (school circulars). `/circulars` (the teacher app's path) opens the same list.
final List<RouteBase> noticesRoutes = [
  GoRoute(path: RoutePaths.circulars, builder: (_, _) => const CircularsScreen()),
  GoRoute(
    path: RoutePaths.circularDetail,
    builder: (_, s) => CircularDetailScreen(id: s.pathParameters['id']!),
  ),
  GoRoute(path: '/circulars', redirect: (_, _) => RoutePaths.circulars),
  GoRoute(path: '/circulars/:id', redirect: (_, s) => RoutePaths.circular(s.pathParameters['id']!)),
];
