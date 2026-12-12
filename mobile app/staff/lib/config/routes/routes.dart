/// Every route path of the app. Tabs are shell branches; the rest are pushed on top.
class RoutePaths {
  RoutePaths._();

  static const login = '/login';
  static const forgot = '/login/forgot';

  // shell branches (office tabs: home, attendance, leave, profile; helper tabs: home, bus, students, profile)
  static const home = '/home';
  static const attendance = '/attendance';
  static const leave = '/leave';
  static const bus = '/bus';
  static const students = '/students';
  static const profile = '/profile';

  // pushed screens
  static const applyLeave = '/leave/apply';
  static const gatePass = '/gate-pass';
  static const notices = '/notices';
  static String notice(String id) => '/notices/$id';
  static const notifications = '/notifications';
  static String trip(String id) => '/bus/trips/$id';
  static String checklist(String id) => '/bus/trips/$id/checklist';
  static const stops = '/students/stops';
  static const tasks = '/tasks';
  static String task(String id) => '/tasks/$id';

  static const signedOutHome = login;
  static const signedInHome = home;

  static bool isPublic(String location) => location.startsWith(login);

  /// Screens only bus helpers have (office staff are sent Home).
  static bool isHelperOnly(String location) => location == bus || location.startsWith('$bus/') || location == students || location.startsWith('$students/');

  /// The screen a push notification's `data.route` opens: one of the routes the server sends
  /// (`/home`, `/attendance`, `/leave`, `/notices`, `/notices/:id`, `/notifications`, `/bus`, `/bus/trips/:id`, `/tasks`,
  /// `/tasks/:id`), else the
  /// notifications list.
  static String pushTarget(String? route) {
    final r = (route ?? '').trim();
    const fixed = {home, attendance, leave, gatePass, notices, notifications, bus, tasks};
    if (fixed.contains(r)) return r;
    if (RegExp(r'^/notices/[A-Za-z0-9_\-]+$').hasMatch(r)) return r;
    if (RegExp(r'^/bus/trips/[A-Za-z0-9_\-]+$').hasMatch(r)) return r;
    if (RegExp(r'^/tasks/[A-Za-z0-9_\-]+$').hasMatch(r)) return r;
    return notifications;
  }
}
