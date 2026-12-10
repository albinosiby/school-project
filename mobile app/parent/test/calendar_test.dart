import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/calendar/models/calendar_models.dart';
import 'package:parent_app/modules/calendar/repositories/firebase_calendar_repository.dart';
import 'package:parent_app/modules/calendar/screens/academic_calendar_screen.dart';
import 'package:parent_app/modules/calendar/screens/exam_timetable_screen.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'helpers/pump_app.dart';

/// `school/calendar` as functions/mobileCalendar.js writes it.
const calendarDoc = {
  'weeklyOff': {'0': 'all'},
  'holidays': [
    {'id': 'h1', 'name': 'Independence Day', 'start': '2026-08-15', 'end': '2026-08-15'},
  ],
  'hierarchies': [
    {
      'id': 'pat_senior', 'name': 'Senior', 'grades': ['11', '12'],
      'weeklyOff': {'0': 'all', '6': [2, 4]},
      'terms': [{'id': 's1', 'name': 'Semester 1', 'start': '2026-06-01', 'end': '2026-10-31'}],
      'exams': [{'key': 'internal_exam#1', 'name': 'Internal exam 1', 'termName': 'Semester 1', 'start': '2026-07-17', 'end': '2026-07-22'}],
      'holidays': [{'id': 'h2', 'name': 'Study leave', 'start': '2026-07-10', 'end': '2026-07-12'}],
    },
    {
      'id': 'pat_primary', 'name': 'Primary', 'grades': ['1', '2'], 'weeklyOff': null,
      'terms': [{'id': 't1', 'name': 'Term 1', 'start': '2026-06-01', 'end': '2026-09-30'}], 'exams': [], 'holidays': [],
    },
  ],
};

/// `par_exam_timetables/{cycleId}__{classId}`.
Map<String, dynamic> timetableDoc(String classId) => {
  'cycleId': 'c1', 'classId': classId, 'title': 'Internal exam 1 · Senior', 'start': '2026-07-17', 'end': '2026-07-22', 'instructions': 'Bring your hall ticket',
  'papers': [
    {'paperId': 'p2', 'subject': 'English', 'date': '2026-07-18', 'start': '10:00', 'end': '11:30', 'duration': 1.5, 'room': 'Room 12', 'status': 'Scheduled'},
    {'paperId': 'p1', 'subject': 'Physics', 'date': '2026-07-17', 'start': '09:00', 'end': '11:00', 'duration': 2, 'room': 'Room 12', 'status': 'Scheduled'},
    {'paperId': 'p3', 'subject': 'Chemistry', 'date': '2026-07-20', 'start': '09:00', 'end': '11:00', 'duration': 2, 'room': '', 'status': 'Postponed'},
  ],
};

void main() {
  group('model', () {
    test('a grade gets its hierarchy\'s terms, exams, holidays and working days over the school\'s', () {
      final senior = SchoolCalendar.fromJson(calendarDoc, '11');
      expect(senior.terms.single.name, 'Semester 1');
      expect(senior.exams.single.note, 'Semester 1');
      expect(senior.holidays.map((h) => h.name), ['Study leave', 'Independence Day']);
      expect(senior.offLine, '2nd & 4th Saturday off · Sunday off');
      expect(senior.isWeeklyOff(DateTime(2026, 7, 11)), isTrue); // 2nd Saturday
      expect(senior.isWeeklyOff(DateTime(2026, 7, 18)), isFalse); // 3rd Saturday: working
      expect(senior.isOff(DateTime(2026, 7, 10)), isTrue); // study leave
      expect(senior.termOn(DateTime(2026, 7, 1))?.name, 'Semester 1');
      // a hierarchy without its own working days follows the school; an unknown grade sees the school's holidays only
      final primary = SchoolCalendar.fromJson(calendarDoc, '1');
      expect(primary.offLine, 'Sunday off');
      expect(primary.holidays.single.name, 'Independence Day');
      final other = SchoolCalendar.fromJson(calendarDoc, '9');
      expect([other.terms, other.exams], [isEmpty, isEmpty]);
      expect(other.holidays, hasLength(1));
    });

    test('a timetable sorts its papers; the next paper skips finished and postponed ones', () {
      final e = ExamTimetable.fromJson(timetableDoc('cls_11A'));
      expect(e.papers.map((p) => p.subject), ['Physics', 'English', 'Chemistry']);
      expect(paperTimeLine(e.papers.first), '09:00 AM – 11:00 AM');
      final year = SchoolYear(exams: [e]);
      expect(year.nextPaper(DateTime(2026, 7, 17, 8))?.$2.subject, 'Physics');
      expect(year.nextPaper(DateTime(2026, 7, 17, 11, 30))?.$2.subject, 'English');
      expect(year.nextPaper(DateTime(2026, 7, 18, 12)), isNull); // Chemistry is postponed
      expect(e.overAt(DateTime(2026, 7, 18, 12)), isTrue);
      expect(daysAwayLine(DateTime(2026, 7, 18), DateTime(2026, 7, 17, 22)), 'Tomorrow');
      expect(entryDatesLine(SchoolCalendar.fromJson(calendarDoc, '11').exams.single), 'Fri, 17 Jul – Wed, 22 Jul · 6 days');
    });
  });

  group('firebase repository', () {
    test('reads the calendar of the child\'s grade and the timetables of the child\'s class', () async {
      const sid = 'sch_1', uid = 'par_1', child = 'stu_101';
      final db = FakeFirebaseFirestore();
      final session = ParentSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)));
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'parent', 'studentIds': [child], 'classIds': ['cls_11A']});
      await db.doc('schools/$sid/students/$child').set({'name': 'Aarav', 'classId': 'cls_11A', 'grade': '11'});
      await session.load();
      await db.doc('schools/$sid/school/calendar').set(calendarDoc);
      await db.doc('schools/$sid/par_exam_timetables/c1__cls_11A').set(timetableDoc('cls_11A'));
      await db.doc('schools/$sid/par_exam_timetables/c1__cls_11B').set({...timetableDoc('cls_11B'), 'title': 'Other class'});
      final repo = FirebaseCalendarRepository(session, clock: () => DateTime(2026, 7, 16));
      final year = await repo.watchYear(child).firstWhere((y) => y.exams.isNotEmpty && !y.calendar.isEmpty);
      expect(year.exams.single.title, 'Internal exam 1 · Senior');
      expect(year.calendar.exams.single.name, 'Internal exam 1');
    });
  });

  group('screens', () {
    setUp(() => setUpTestApp(signedIn: true));

    testWidgets('exam timetable: the next paper with its time, then every paper', (t) async {
      await pumpApp(t, location: '/more/exams');
      expect(find.text('Exam timetable'), findsOneWidget);
      // the demo exam runs today: English 10:00 – 11:30 (or Mathematics tomorrow once it is over)
      expect(find.byKey(const Key('next-paper')), findsOneWidget);
      expect(find.text('Mid-term exam'), findsOneWidget);
      expect(find.text('Mathematics'), findsWidgets);
      expect(find.textContaining('Room'), findsNothing);
      expect(find.textContaining('10:00 AM – 11:30 AM'), findsWidgets);
      expect(find.text('Postponed'), findsOneWidget);
      expect(find.textContaining('Bring your hall ticket'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Unit test 1'), 300, scrollable: find.descendant(of: find.byKey(const Key('exam-timetable-list')), matching: find.byType(Scrollable)));
      expect(find.text('Over'.toUpperCase()), findsOneWidget);
    });

    testWidgets('academic calendar: the running term, weekly off, and what is coming up', (t) async {
      await pumpApp(t, location: '/more/calendar');
      expect(find.text('Academic calendar'), findsOneWidget);
      expect(find.descendant(of: find.byKey(const Key('current-term')), matching: find.text('Term 1')).evaluate().isNotEmpty || find.text('Term 1').evaluate().isNotEmpty, isTrue);
      expect(find.byKey(const Key('weekly-off')), findsOneWidget);
      expect(find.text('2nd & 4th Saturday off · Sunday off'), findsOneWidget);
      await t.scrollUntilVisible(find.text('Festival holiday'), 300, scrollable: find.descendant(of: find.byKey(const Key('academic-calendar-list')), matching: find.byType(Scrollable)));
      expect(find.text('Festival holiday'), findsOneWidget);
    });

    testWidgets('More links to both screens', (t) async {
      await pumpApp(t, location: '/more');
      expect(find.text('Exam Timetable'), findsOneWidget);
      expect(find.text('Academic Calendar'), findsOneWidget);
    });
  });
}
