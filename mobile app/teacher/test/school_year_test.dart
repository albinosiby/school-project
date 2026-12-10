// The exam timetable of the teacher's classes and the academic calendar (`cal_year`).
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:teacher_app/config/routes/modules/engage_routes.dart';
import 'package:teacher_app/modules/engage/models/school_year_models.dart';
import 'package:teacher_app/utils/services/data_store.dart';
import 'package:teacher_app/utils/services/firebase/store_adapters.dart';
import 'helpers/pump_app.dart';

final ctx = AdapterContext(schoolId: 's1', staffId: 'stf_025', authUid: 'uid1', clock: () => DateTime(2026, 7, 16, 9));

void main() {
  group('SchoolYearAdapter', () {
    final Remote remote = {
      'assignments': [
        {'id': 'a1', 'teacherId': 'stf_025', 'classId': 'cls_11A', 'subject': 'Physics'},
        {'id': 'a2', 'teacherId': 'stf_025', 'classId': 'cls_11B', 'subject': 'Physics'},
      ],
      'classes': [
        {'id': 'cls_11A', 'grade': '11', 'section': 'A'},
        {'id': 'cls_11B', 'grade': '11', 'section': 'B'},
      ],
      'exm_cycles': [
        {'id': 'c1', 'title': 'Internal exam 1 · Senior', 'publicationState': 'published'},
        {'id': 'c2', 'title': 'Draft exam', 'publicationState': 'draft'},
      ],
      'exm_papers': [
        {'id': 'p1', 'cycleId': 'c1', 'subject': 'Physics', 'date': '2026-07-17', 'start': '09:00', 'duration': 2, 'classIds': ['cls_11A', 'cls_11B', 'cls_12A'], 'rooms': {'cls_11A': 'Room 12', 'cls_11B': 'Hall 2'}},
        {'id': 'p2', 'cycleId': 'c1', 'subject': 'English', 'date': '2026-07-18', 'start': '10:00', 'duration': 1.5, 'classIds': ['cls_11A'], 'venue': 'Main hall', 'scheduleStatus': 'Postponed'},
        {'id': 'p3', 'cycleId': 'c1', 'subject': 'Biology', 'date': '2026-07-20', 'start': '09:00', 'duration': 2, 'classIds': ['cls_12A']}, // not my class
        {'id': 'p4', 'cycleId': 'c2', 'subject': 'Draft', 'date': '2026-07-21', 'start': '09:00', 'duration': 2, 'classIds': ['cls_11A']}, // not published
      ],
      'school': [
        {
          'id': 'calendar',
          'weeklyOff': {'0': 'all'},
          'holidays': [{'id': 'h1', 'name': 'Independence Day', 'start': '2026-08-15', 'end': '2026-08-15'}],
          'hierarchies': [
            {
              'id': 'pat_senior', 'name': 'Senior', 'grades': ['11', '12'], 'weeklyOff': {'0': 'all', '6': [2, 4]},
              'terms': [{'id': 's1', 'name': 'Semester 1', 'start': '2026-06-01', 'end': '2026-10-31'}],
              'exams': [{'key': 'internal_exam#1', 'name': 'Internal exam 1', 'termName': 'Semester 1', 'start': '2026-07-17', 'end': '2026-07-22'}],
              'holidays': [{'id': 'h2', 'name': 'Study leave', 'start': '2026-07-10', 'end': '2026-07-12'}],
            },
            {'id': 'pat_primary', 'name': 'Primary', 'grades': ['1', '2'], 'weeklyOff': null, 'terms': [{'id': 't1', 'name': 'Term 1', 'start': '2026-06-01', 'end': '2026-09-30'}], 'exams': [], 'holidays': []},
          ],
        },
      ],
    };
    final rows = const SchoolYearAdapter().build(ctx, remote);
    Rec byId(String id) => rows.firstWhere((r) => r['id'] == id);

    test('papers: only published papers of my classes, with their time', () {
      expect([for (final r in rows) if (r['kind'] == 'paper') r['id']], ['p_p1', 'p_p2']);
      expect(byId('p_p1').containsKey('room'), isFalse);
      expect(byId('p_p1'), allOf(containsPair('cls', '11-A, 11-B'), containsPair('end', '11:00'), containsPair('exam', 'Internal exam 1 · Senior')));
      expect(byId('p_p2'), allOf(containsPair('status', 'Postponed'), containsPair('end', '11:30')));
    });

    test('weekly off rule: every Sunday, and the 2nd and 4th Saturday', () {
      final rule = Map<String, dynamic>.from(byId('off_pat_senior')['rule'] as Map);
      expect(offOn(rule, DateTime(2026, 7, 5)), isTrue); // Sunday
      expect(offOn(rule, DateTime(2026, 7, 4)), isFalse); // 1st Saturday
      expect(offOn(rule, DateTime(2026, 7, 11)), isTrue); // 2nd Saturday
      expect(offOn(rule, DateTime(2026, 7, 25)), isTrue); // 4th Saturday
      expect(offOn(rule, DateTime(2026, 7, 15)), isFalse); // Wednesday
    });

    test('school events: only published ones, with their days', () {
      final withEvents = const SchoolYearAdapter().build(ctx, {
        ...remote,
        'calendar_events': [
          {'id': 'e1', 'title': 'Sports day', 'status': 'published', 'start': '2026-08-20', 'end': '2026-08-21', 'venue': 'Ground'},
          {'id': 'e2', 'title': 'Draft event', 'status': 'draft', 'start': '2026-08-22', 'end': '2026-08-22'},
        ],
      });
      expect([for (final r in withEvents) if (r['kind'] == 'event') '${r['name']} ${r['start']} ${r['end']} ${r['note']}'], ['Sports day 2026-08-20 2026-08-21 Ground']);
    });

    test('calendar: the hierarchy of the grades I teach, the school holidays and the weekly off days', () {
      expect([for (final r in rows) if (r['kind'] == 'term') r['name']], ['Semester 1']);
      expect([for (final r in rows) if (r['kind'] == 'exam') '${r['name']} (${r['note']})'], ['Internal exam 1 (Semester 1)']);
      expect([for (final r in rows) if (r['kind'] == 'holiday') r['name']], ['Study leave', 'Independence Day']);
      expect([for (final r in rows) if (r['kind'] == 'off') '${r['name']}: ${r['line']}'], ['Senior: 2nd & 4th Saturday off · Sunday off']);
      expect(SchoolYearAdapter.offLine({'0': 'all', '3': 'all'}), 'Wednesday off · Sunday off');
    });

    test('is read-only', () {
      expect(const SchoolYearAdapter().readOnly, isTrue);
      expect(const SchoolYearAdapter().write(ctx, remote, rows.first), isEmpty);
    });
  });

  testWidgets('Exams & Calendar: papers with their time, then the academic calendar', (t) async {
    await setUpTestApp();
    final orig = FlutterError.onError;
    FlutterError.onError = (d) => d.exceptionAsString().contains('overflowed') ? null : orig?.call(d);
    addTearDown(() => FlutterError.onError = orig);
    await pumpScreen(t, location: '/school-year', routes: engageRoutes);
    expect(find.text('Exams & Calendar'), findsOneWidget);
    expect(find.textContaining('Room'), findsNothing);
    expect(find.textContaining('10:00 AM – 11:30 AM'), findsWidgets);
    expect(find.text('Today'), findsOneWidget);
    await t.ensureVisible(find.text('Academic calendar'));
    await t.pump(const Duration(milliseconds: 100));
    await t.tap(find.text('Academic calendar'));
    await t.pumpAndSettle();
    await t.scrollUntilVisible(find.text('2nd & 4th Saturday off · Sunday off'), 200, scrollable: find.descendant(of: find.byKey(const Key('school-year-list')), matching: find.byType(Scrollable)).first);
    expect(find.text('2nd & 4th Saturday off · Sunday off'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Term 1'), 200, scrollable: find.descendant(of: find.byKey(const Key('school-year-list')), matching: find.byType(Scrollable)).first);
    expect(find.text('Term 1'), findsOneWidget);
    await t.scrollUntilVisible(find.text('Festival holiday'), 300, scrollable: find.descendant(of: find.byKey(const Key('school-year-list')), matching: find.byType(Scrollable)).first);
    expect(find.text('Festival holiday'), findsOneWidget);
  });

  testWidgets('Academic calendar: a month grid with every date; a tapped date shows what is on it', (t) async {
    await setUpTestApp();
    final orig = FlutterError.onError;
    FlutterError.onError = (d) => d.exceptionAsString().contains('overflowed') ? null : orig?.call(d);
    addTearDown(() => FlutterError.onError = orig);
    await pumpScreen(t, location: '/school-year?tab=calendar', routes: engageRoutes);
    final now = DateTime.now();
    String iso(DateTime d) => '${d.year}-${'${d.month}'.padLeft(2, '0')}-${'${d.day}'.padLeft(2, '0')}';
    // every date of this month has a cell
    final last = DateTime(now.year, now.month + 1, 0).day;
    for (var d = 1; d <= last; d++) {
      expect(find.byKey(ValueKey('day-${iso(DateTime(now.year, now.month, d))}')), findsOneWidget);
    }
    // today is picked first: the exam running today is listed under the grid
    expect(find.text('Mid-term exam'), findsWidgets);
    // the sports day, 8 days from now (maybe next month)
    final sports = now.add(const Duration(days: 8));
    if (sports.month != now.month) {
      await t.tap(find.byKey(const Key('month-next')));
      await t.pumpAndSettle();
    }
    expect(find.text('Annual sports day'), findsNothing);
    await t.tap(find.byKey(ValueKey('day-${iso(sports)}')));
    await t.pumpAndSettle();
    expect(find.text('Annual sports day'), findsOneWidget);
  });
}
