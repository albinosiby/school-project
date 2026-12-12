import '../../../config/routes/routes.dart';
import 'notification_models.dart';

/// Where tapping a notification goes: the circular for a school notice, the row's `route` when the parent app has
/// that screen, else the notification's own detail page.
String notificationTarget(AppNotification n) {
  final notice = n.noticeId;
  if (notice != null && notice.isNotEmpty) return RoutePaths.circular(notice);
  return mapNotificationRoute(n.actionRoute ?? '') ?? RoutePaths.notification(n.id);
}

const _sections = {'attendance', 'homework', 'marks', 'timetable', 'resources'};

/// A `route` from a `par_notifications` row (or a push's data) as a parent app location, or null when there is no
/// screen for it (empty, `/notifications`, unknown). Routes the functions send to parents are kept; teacher-app style
/// paths that can reach a parent row are translated.
String? mapNotificationRoute(String route) {
  final raw = route.trim();
  if (raw.isEmpty) return null;
  final Uri uri;
  try {
    uri = Uri.parse(raw);
  } catch (_) {
    return null;
  }
  final p = uri.pathSegments.where((s) => s.isNotEmpty).toList();
  final path = '/${p.join('/')}';

  switch (path) {
    // tabs
    case RoutePaths.home || RoutePaths.fees || RoutePaths.messages || RoutePaths.more:
      return path;
    case RoutePaths.academics:
      final s = uri.queryParameters['section'];
      return s != null && _sections.contains(s) ? RoutePaths.academicsSection(s) : RoutePaths.academics;
    // pushed screens with fixed paths
    case RoutePaths.trackLive ||
        RoutePaths.documents ||
        RoutePaths.leave ||
        RoutePaths.leaveApply ||
        RoutePaths.gatePass ||
        RoutePaths.liveClasses ||
        RoutePaths.tests ||
        RoutePaths.examTimetable ||
        RoutePaths.academicCalendar ||
        RoutePaths.assignmentMarks ||
        RoutePaths.newMessage ||
        RoutePaths.studentProfile ||
        RoutePaths.certificates ||
        RoutePaths.ptm ||
        RoutePaths.teachers ||
        RoutePaths.profile ||
        RoutePaths.settings ||
        RoutePaths.circulars:
      return path;
    // teacher-app style paths
    case '/marks' || '/results':
      return RoutePaths.academicsSection('marks');
    case '/attendance':
      return RoutePaths.academicsSection('attendance');
    case '/timetable':
      return RoutePaths.academicsSection('timetable');
    case '/homework':
      return RoutePaths.academicsSection('homework');
    case '/resources':
      return RoutePaths.academicsSection('resources');
    case '/circulars':
      return RoutePaths.circulars;
    case '/live-classes' || '/live':
      return RoutePaths.liveClasses;
    case '/meetings':
      return RoutePaths.ptm;
  }

  // paths with an id
  if (p.length == 3 && p[0] == 'academics' && p[1] == 'homework') return RoutePaths.homework(p[2]);
  if (p.length == 3 && p[0] == 'academics' && p[1] == 'marks') return RoutePaths.marks(p[2]);
  if (p.length == 3 && p[0] == 'messages' && p[1] == 'thread') return '/messages/thread/${p[2]}';
  if (p.length == 3 && p[0] == 'more' && p[1] == 'tests') return RoutePaths.test(p[2]);
  if (p.length == 2 && (p[0] == 'notices' || p[0] == 'circulars')) return RoutePaths.circular(p[1]);
  if (p.length == 2 && p[0] == 'homework') return RoutePaths.homework(p[1]);
  if (p.length == 2 && p[0] == 'tests') return RoutePaths.test(p[1]);
  if (p.length == 2 && p[0] == 'messages') return '/messages/thread/${p[1]}';
  if (p.isNotEmpty && p[0] == 'leave-management') return RoutePaths.leave;
  // /notifications, /notifications/{id} and anything the app has no screen for
  return null;
}

/// Label of the detail page's button that opens [n]'s target.
String notificationActionLabel(AppNotification n) {
  if (n.noticeId != null) return 'Read circular';
  return switch (n.type) {
    'homework' => 'Open homework',
    'exam' => 'Open academics',
    'results' => 'View results',
    'test' => 'Open online test',
    'resource' => 'Open resources',
    'live' => 'Open live classes',
    'attendance' => 'View attendance',
    'leave' => 'View leave requests',
    'fees' => 'View fees',
    'message' || 'chat' || 'meeting' => 'Open conversation',
    'transport' => 'Track the bus',
    'ptm' => 'Open meetings',
    'behaviour' => 'View behaviour',
    'documents' => 'Open document requests',
    'certificate' => 'View certificates',
    'gatepass' => 'View gate pass',
    _ => n.actionLabel ?? 'Open',
  };
}
