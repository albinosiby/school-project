import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../design_system/design_system.dart';
import '../../di/injection.dart';
import '../../modules/auth/bloc/auth_bloc.dart';
import '../../modules/auth/screens/forgot_password_screen.dart';
import '../../modules/auth/screens/login_screen.dart';
import '../../modules/bus/screens/bus_screen.dart';
import '../../modules/crew_attendance/screens/crew_attendance_screen.dart';
import '../../modules/crew_leave/screens/apply_leave_screen.dart';
import '../../modules/crew_leave/screens/leave_screen.dart';
import '../../modules/gate_pass/screens/staff_gate_pass_screen.dart';
import '../../modules/home/screens/home_screen.dart';
import '../../modules/institutions/bloc/institution_bloc.dart';
import '../../modules/notices/screens/notice_detail_screen.dart';
import '../../modules/notices/screens/notices_screen.dart';
import '../../modules/notifications/screens/notifications_screen.dart';
import '../../modules/profile/screens/profile_screen.dart';
import '../../modules/shell/screens/staff_shell.dart';
import '../../modules/staff_attendance/screens/staff_attendance_screen.dart';
import '../../modules/staff_leave/screens/staff_apply_leave_screen.dart';
import '../../modules/staff_leave/screens/staff_leave_screen.dart';
import '../../modules/students/screens/stops_screen.dart';
import '../../modules/students/screens/students_screen.dart';
import '../../modules/tasks/screens/task_detail_screen.dart';
import '../../modules/tasks/screens/tasks_screen.dart';
import '../../modules/trips/screens/checklist_screen.dart';
import '../../modules/trips/screens/trip_detail_screen.dart';
import 'routes.dart';

/// Re-runs the router redirect whenever [stream] emits.
class GoRouterRefreshStream extends ChangeNotifier {
  GoRouterRefreshStream(Stream<dynamic> stream) {
    _sub = stream.asBroadcastStream().listen((_) => notifyListeners());
  }
  late final StreamSubscription<dynamic> _sub;

  @override
  void dispose() {
    _sub.cancel();
    super.dispose();
  }
}

/// Auth guard: signed-out users only see the sign-in screens; signed-in users skip them; office staff never see the
/// bus helper's screens.
String? authRedirect(AuthState auth, String location) {
  if (auth.status == AuthStatus.unknown || auth.status == AuthStatus.authenticating) return null;
  final signedIn = auth.isAuthenticated;
  if (!signedIn && !RoutePaths.isPublic(location)) return RoutePaths.signedOutHome;
  if (signedIn && RoutePaths.isPublic(location)) return RoutePaths.signedInHome;
  if (signedIn && auth.user!.isOffice && RoutePaths.isHelperOnly(location)) return RoutePaths.home;
  return null;
}

/// Opens a notification's route: tab screens are switched to, the others pushed on top.
void openAppRoute(BuildContext context, String? route) {
  final target = RoutePaths.pushTarget(route);
  const tabs = {RoutePaths.home, RoutePaths.attendance, RoutePaths.leave, RoutePaths.bus};
  tabs.contains(target) ? context.go(target) : context.push(target);
}

/// The office or the helper version of a screen, by the signed-in role.
class ByRole extends StatelessWidget {
  const ByRole({super.key, required this.office, required this.helper});
  final Widget Function() office, helper;
  @override
  Widget build(BuildContext context) {
    final helperRole = context.select<AuthBloc, bool>((b) => b.state.user?.isHelper ?? false);
    return helperRole ? helper() : office();
  }
}

GoRouter createRouter(AuthBloc auth, {String initialLocation = RoutePaths.home}) => GoRouter(
  initialLocation: initialLocation,
  refreshListenable: GoRouterRefreshStream(auth.stream),
  redirect: (context, state) => authRedirect(auth.state, state.matchedLocation),
  routes: [
    GoRoute(
      path: RoutePaths.login,
      // the school directory (cache-first) behind the sign-in screen's School field
      builder: (_, _) => BlocProvider(
        create: (_) => getIt<InstitutionBloc>()..add(const InstitutionsRequested()),
        child: const LoginScreen(),
      ),
      routes: [GoRoute(path: 'forgot', builder: (_, _) => const ForgotPasswordScreen())],
    ),
    StatefulShellRoute.indexedStack(
      builder: (context, state, shell) => StaffShell(navigationShell: shell),
      branches: [
        StatefulShellBranch(routes: [GoRoute(path: RoutePaths.home, builder: (_, _) => const HomeScreen())]),
        StatefulShellBranch(
          routes: [
            GoRoute(
              path: RoutePaths.attendance,
              builder: (_, _) => ByRole(office: () => const StaffAttendanceScreen(), helper: () => const CrewAttendanceScreen()),
            ),
          ],
        ),
        StatefulShellBranch(
          routes: [
            GoRoute(path: RoutePaths.leave, builder: (_, _) => ByRole(office: () => const StaffLeaveScreen(), helper: () => const LeaveScreen())),
          ],
        ),
        StatefulShellBranch(routes: [GoRoute(path: RoutePaths.bus, builder: (_, _) => const BusScreen())]),
        StatefulShellBranch(routes: [GoRoute(path: RoutePaths.students, builder: (_, _) => const StudentsScreen())]),
        StatefulShellBranch(routes: [GoRoute(path: RoutePaths.profile, builder: (_, _) => const ProfileScreen())]),
      ],
    ),
    // pushed screens (fixed paths before their ":id" siblings)
    GoRoute(
      path: RoutePaths.applyLeave,
      builder: (_, _) => ByRole(office: () => const StaffApplyLeaveScreen(), helper: () => const ApplyLeaveScreen()),
    ),
    GoRoute(path: RoutePaths.gatePass, builder: (_, _) => const StaffGatePassScreen()),
    GoRoute(path: RoutePaths.notices, builder: (_, _) => const NoticesScreen()),
    GoRoute(path: '/notices/:id', builder: (_, s) => NoticeDetailScreen(id: s.pathParameters['id']!)),
    GoRoute(path: RoutePaths.notifications, builder: (_, _) => const NotificationsScreen()),
    GoRoute(path: RoutePaths.stops, builder: (_, _) => const StopsScreen()),
    GoRoute(path: RoutePaths.tasks, builder: (_, _) => const TasksScreen()),
    GoRoute(path: '/tasks/:id', builder: (_, s) => TaskDetailScreen(id: s.pathParameters['id']!)),
    GoRoute(path: '/bus/trips/:id', builder: (_, s) => TripDetailScreen(tripId: s.pathParameters['id']!)),
    GoRoute(path: '/bus/trips/:id/checklist', builder: (_, s) => ChecklistScreen(tripId: s.pathParameters['id']!)),
  ],
  errorBuilder: (context, state) => DetailScaffold(
    title: 'Page not found',
    body: AppEmptyState('Nothing here', hint: 'No screen for ${state.uri}', icon: Icons.explore_off_outlined),
  ),
);
