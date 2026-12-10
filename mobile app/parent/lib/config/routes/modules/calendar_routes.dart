import 'package:go_router/go_router.dart';
import '../../../modules/assignments/screens/assignment_marks_screen.dart';
import '../../../modules/calendar/screens/academic_calendar_screen.dart';
import '../../../modules/calendar/screens/exam_timetable_screen.dart';
import '../routes.dart';

/// Pushed routes of the calendar module: the academic calendar and the exam timetable.
final List<RouteBase> calendarRoutes = [
  GoRoute(path: RoutePaths.academicCalendar, builder: (_, _) => const AcademicCalendarScreen()),
  GoRoute(path: RoutePaths.examTimetable, builder: (_, _) => const ExamTimetableScreen()),
  GoRoute(path: RoutePaths.assignmentMarks, builder: (_, _) => const AssignmentMarksScreen()),
];
