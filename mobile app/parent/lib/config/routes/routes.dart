/// Path constants (Figma "Parent App"). Tab roots live in the StatefulShellRoute; everything else is pushed.
class RoutePaths {
  RoutePaths._();

  // Sign-in (public): search the school and sign in to it
  static const login = '/login';
  // Onboarding 4 (signed in, before the tabs)
  static const selectChild = '/select-child';

  /// Select Student opened from inside the app to switch the child (back button, returns where it was opened).
  static const switchChild = '$selectChild?switch=1';

  // Tabs (dock): Home, Academics, Fees, Messages, More
  static const home = '/home';
  static const academics = '/academics'; // ?section=attendance|homework|marks|timetable|tests|resources
  static const fees = '/fees';
  static const messages = '/messages';
  static const more = '/more';

  // Home module — 1.1 Track Live, 1.2 Apply Leave
  static const trackLive = '/home/track';
  static const documents = '/more/documents'; // document requests from teachers (classShare.js notifications)
  static const leave = '/more/leave';
  static const leaveApply = '/more/leave/apply';
  static const gatePass = '/more/gate-pass';
  static const liveClasses = '/more/live';
  // Online tests (par_tests): list and one test (also the push route of test notifications)
  static const tests = '/more/tests';
  static const testDetail = '/more/tests/:id';
  static String test(String id) => '/more/tests/$id';

  // Calendar module: the year's terms, exams and holidays, and the class's exam timetables (also the push route of
  // the exam-day reminder, functions/examDayReminders.js)
  static const academicCalendar = '/more/calendar';
  static const examTimetable = '/more/exams';
  // marks in the school's graded assignments (par_assignments); homework is a section of Academics
  static const assignmentMarks = '/more/assignments';

  // Academics module
  static const homeworkDetail = '/academics/homework/:id';
  static const marksDetail = '/academics/marks/:id';
  static String homework(String id) => '/academics/homework/$id';
  static String marks(String id) => '/academics/marks/$id';
  static String academicsSection(String s) => '/academics?section=$s';

  // Messages module — 4 Messages (tab), 4.1 View, 4.2 New
  static const chat = '/messages/thread/:id';
  static const newMessage = '/messages/new';
  static String chatWith(String id, {String? teacher, String? role}) =>
      Uri(path: '/messages/thread/$id', queryParameters: {'teacher': ?teacher, 'role': ?role}).toString();

  /// New Message prefilled with a recipient ([to] = contact id) or reopening a draft.
  static String newMessageWith({String? to, String? draft}) =>
      Uri(path: newMessage, queryParameters: {'to': ?to, 'draft': ?draft}).toString();

  // Profile module — 6 Profile, 6.1 Edit, 6.2 Settings, 6.2.1 Privacy, 7 Notifications, 7.1 Detail
  static const profile = '/more/profile';
  static const settings = '/more/settings';
  static const privacyPolicy = '/more/settings/privacy';
  static const notifications = '/notifications';
  static const notificationDetail = '/notifications/:id';
  static String notification(String id) => '/notifications/$id';

  // Notices module — school circulars (com_notices) and one circular with its acknowledgement
  static const circulars = '/notices';
  static const circularDetail = '/notices/:id';
  static String circular(String id) => '/notices/$id';

  // Student module — 5.1 Student Profile, 5.2 Certificates, 5.5 PTM, 5.6 Teachers
  static const studentProfile = '/more/student';
  static const certificates = '/more/certificates';
  static const ptm = '/more/ptm';
  static const teachers = '/more/teachers';

  /// PTM screen with the request sheet opened for [teacherId] (Teachers list -> "Request PTM").
  static String ptmWith(String teacherId) => '$ptm?teacher=$teacherId';

  /// Auth guard targets: signed-out users land on sign-in; a guardian who has just signed in goes to Select Student Profile.
  static const signedOutHome = login;
  static const signedInHome = selectChild;

  static const _public = {login};
  static bool isPublic(String location) => _public.contains(location);
}
