import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:teacher_app/design_system/design_system.dart' show AppButton, AppTextField;
import 'package:teacher_app/config/routes/modules/lessons_routes.dart';
import 'package:teacher_app/config/routes/routes.dart';
import 'package:teacher_app/di/injection.dart';
import 'package:teacher_app/modules/lessons/bloc/lesson_plans_bloc.dart';
import 'package:teacher_app/modules/lessons/bloc/lesson_plans_events.dart';
import 'package:teacher_app/modules/lessons/bloc/lesson_plans_states.dart';
import 'package:teacher_app/modules/lessons/models/lesson_plan_models.dart';
import 'package:teacher_app/modules/lessons/bloc/online_tests_bloc.dart';
import 'package:teacher_app/modules/lessons/bloc/online_tests_events.dart';
import 'package:teacher_app/modules/lessons/bloc/online_tests_states.dart';
import 'package:teacher_app/modules/lessons/models/online_test_models.dart';
import 'package:teacher_app/modules/more/bloc/more_bloc.dart';
import 'package:teacher_app/modules/more/bloc/more_events.dart';
import 'package:teacher_app/modules/more/bloc/more_states.dart';
import 'package:teacher_app/modules/more/screens/more_screen.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';
import 'helpers/pump_app.dart';

late LocalDatabaseService db;

Future<void> open(WidgetTester t, String location) async {
  await pumpScreen(t, location: location, routes: [
    GoRoute(path: RoutePaths.more, builder: (_, _) => const Scaffold(body: MoreScreen())),
    ...lessonsRoutes,
    for (final p in [RoutePaths.liveClasses, RoutePaths.messages, RoutePaths.timetable, RoutePaths.tasks]) GoRoute(path: p, builder: (_, _) => Text('AT $p')),
  ]);
}

Future<void> see(WidgetTester t, Finder f) async {
  await t.scrollUntilVisible(f, 300, scrollable: find.byType(Scrollable).first);
  await t.pump();
}

void main() {
  setUp(() async => db = await setUpTestApp());

  group('blocs', () {
    test('more bloc summarises other modules and reacts to changes', () async {
      final bloc = getIt<MoreBloc>()..add(const MoreLoadRequested());
      await expectLater(bloc.stream, emitsThrough(predicate<MoreState>((s) => s.status == MoreStatus.loaded)));
      expect(bloc.state.summary.activePlans, 3);
      expect(bloc.state.summary.draftPlans, 2);
      expect(bloc.state.summary.upcomingTests, 2);
      final unread = db.list('ms_messages').fold<int>(0, (a, m) => a + (m['unread'] as int? ?? 0));
      expect(bloc.state.summary.unreadMessages, unread);
      db.update('ts_tests', 'ts_1', {'status': 'live'});
      await expectLater(bloc.stream, emitsThrough(predicate<MoreState>((s) => s.summary.upcomingTests == 1)));
      await bloc.close();
    });

    test('lesson plans bloc: mark taught with a note, save, copy to a section, send for review, delete', () async {
      final bloc = getIt<LessonPlansBloc>()..add(const LessonPlansLoadRequested());
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.status == LessonPlansStatus.loaded)));
      expect(bloc.state.plans.length, 6);
      bloc.add(const LessonSessionMarked('lp_1', 's3', SessionStatus.taught, note: 'Ran out of time for pair practice'));
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.byId('lp_1')!.sessions[2].taught)));
      expect(bloc.state.byId('lp_1')!.sessions[2].note, 'Ran out of time for pair practice');
      expect(bloc.state.byId('lp_1')!.taughtCount, 3);
      bloc.add(LessonPlanSaved(bloc.state.byId('lp_2')!.copyWith(id: '', code: '', title: 'Copy plan')));
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.plans.length == 7)));
      bloc.add(const LessonPlanCopied('lp_1', cls: '10-A', classId: 'cls_10A'));
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.plans.any((p) => p.copiedFrom == 'lp_1'))));
      final copy = bloc.state.plans.firstWhere((p) => p.copiedFrom == 'lp_1');
      expect((copy.cls, copy.draft, copy.taughtCount, copy.sessions.length), ('10-A', true, 0, 5));
      bloc.add(const LessonPlanReviewRequested('lp_3'));
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.byId('lp_3')!.review.state == ReviewState.submitted)));
      bloc.add(const LessonPlanDeleted('lp_6'));
      await expectLater(bloc.stream, emitsThrough(predicate<LessonPlansState>((s) => s.byId('lp_6') == null)));
      await bloc.close();
    });

    test('old plans (milestones) read as sessions; dates come from the timetable', () {
      final old = LessonPlan.fromJson({
        'id': 'x', 'cls': '10-B', 'subject': 'Mathematics', 'title': 'Old', 'date': '2026-11-20', 'outcome': 'Solve quadratics',
        'milestones': [{'title': 'Formula', 'done': true}, {'title': 'Graphs', 'done': false}],
        'objectives': [{'title': 'Derive the formula'}],
      });
      expect([for (final s in old.sessions) (s.focus, s.status)], [('Formula', SessionStatus.taught), ('Graphs', SessionStatus.planned)]);
      expect(old.outcomes, ['Derive the formula', 'Solve quadratics']);
      // Mon P2 and Wed P4 from Thu 2026-11-20: next Mon, Wed, Mon
      final d = suggestSessionDates(periods: const [(day: 1, slot: 'P2'), (day: 3, slot: 'P4')], from: '2026-11-20', count: 3);
      expect(d.map((e) => '${e.date} ${e.slot}'), ['2026-11-23 P2', '2026-11-25 P4', '2026-11-30 P2']);
      // a period that is already over today is skipped
      final later = suggestSessionDates(
        periods: const [(day: 1, slot: 'P2'), (day: 3, slot: 'P4')],
        from: '2026-11-23',
        count: 2,
        skip: (date, slot) => date == '2026-11-23' && slot == 'P2',
      );
      expect(later.map((e) => '${e.date} ${e.slot}'), ['2026-11-25 P4', '2026-11-30 P2']);
    });
    test('online tests bloc starts, ends, reuses and saves', () async {
      final bloc = getIt<OnlineTestsBloc>()..add(const OnlineTestsLoadRequested());
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.status == OnlineTestsStatus.loaded)));
      bloc.add(const OnlineTestStarted('ts_1'));
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.byId('ts_1')?.status == 'live')));
      expect(bloc.state.byId('ts_1')!.startedAt, isNotEmpty, reason: 'starting opens the answer window');
      bloc.add(const OnlineTestEnded('ts_1'));
      // no answer sheets: the summary is real (zero), not made up
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.byId('ts_1')?.status == 'completed')));
      expect(bloc.state.byId('ts_1')!.results, const TestResults(submitted: 0, avg: 0, high: 0, low: 0));
      bloc.add(const OnlineTestEnded('ts_3'));
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.byId('ts_3')?.status == 'completed')));
      expect(bloc.state.byId('ts_3')!.results, const TestResults(submitted: 2, avg: 20, high: 2, low: 0));
      bloc.add(const OnlineTestReused('ts_4'));
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.tests.length == 5 && s.tests.first.status == 'draft')));
      expect(bloc.state.tests.first.title, endsWith('(Copy)'));
      bloc.add(OnlineTestSaved(bloc.state.byId('ts_2')!.copyWith(title: 'Renamed'), publish: true));
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.byId('ts_2')?.title == 'Renamed')));
      expect(db.list('ts_notices'), isNotEmpty);
      await bloc.close();
    });

    test('online tests bloc: results by roll, short answers marked by the teacher', () async {
      final bloc = getIt<OnlineTestsBloc>()..add(const OnlineTestsLoadRequested());
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.status == OnlineTestsStatus.loaded)));
      final rs = bloc.state.resultsOf('ts_3');
      expect(rs.map((r) => r.name), ['Aarav Sharma', 'Ananya Reddy']);
      expect(rs.first.answerText(bloc.state.byId('ts_3')!.questions.first), 'A. 1');
      bloc.add(OnlineTestAnswerMarked(rs.first, 'ts_3_q3', 2));
      await expectLater(bloc.stream, emitsThrough(predicate<OnlineTestsState>((s) => s.resultsOf('ts_3').first.pending == 0)));
      final r = bloc.state.resultsOf('ts_3').first;
      expect([r.score, r.percent, r.manual['ts_3_q3'], r.marks['ts_3_q3']], [4, 80, 2, 2]);
      await bloc.close();
    });

    test('grading matches the server: keys for choices, teacher marks capped, blanks zero', () {
      const qs = [
        TestQuestion(id: 'a', prompt: 'a', options: ['x', 'y'], correct: 1),
        TestQuestion(id: 'b', type: 'True / False', prompt: 'b', options: ['True', 'False'], correct: 0),
        TestQuestion(id: 'c', type: 'Short Answer', prompt: 'c', marks: 3),
      ];
      final g = gradeAnswers(qs, {'a': 1, 'b': 1, 'c': 'text'}, {});
      expect([g.score, g.total, g.pending, g.percent], [1, 5, 1, 20]);
      expect(gradeAnswers(qs, {'a': 1, 'b': 0, 'c': 'text'}, {'c': 9}).score, 5);
      expect(gradeAnswers(qs, {}, {}).pending, 0);
      expect(resultsSummary(const [
        TestResult(id: '1', testId: 't', studentId: 's1', score: 6, total: 7),
        TestResult(id: '2', testId: 't', studentId: 's2', score: 2, total: 7),
      ]), const TestResults(submitted: 2, avg: 57, high: 6, low: 2));
    });
  });

  testWidgets('more hub routes to tools', (t) async {
    await open(t, RoutePaths.more);
    expect(find.text('TEACHING'), findsOneWidget);
    expect(find.text('3 active'), findsOneWidget); // lesson plans count
    await t.tap(find.text('Lesson Plans'));
    await t.pumpAndSettle();
    expect(find.byTooltip('New lesson plan'), findsOneWidget);
  });

  testWidgets('lesson plans: today, list, edit validation + create', (t) async {
    await open(t, RoutePaths.lessonPlans);
    expect(find.text("TODAY'S LESSONS"), findsOneWidget);
    expect(find.text('Discriminant and nature of roots'), findsOneWidget);
    expect(find.text('Quadratic Equations'), findsWidgets);
    await t.tap(find.byTooltip('New lesson plan'));
    await t.pumpAndSettle();
    await t.tap(find.text('Save plan'));
    await t.pumpAndSettle();
    expect(find.textContaining('Enter a title'), findsOneWidget);
    await t.enterText(find.widgetWithText(TextFormField, 'Chapter title, e.g. Quadratic Equations'), 'Circles');
    await see(t, find.text('Add a session'));
    await t.tap(find.text('Add a session'));
    await t.pumpAndSettle();
    await t.tap(find.text('Save plan'));
    await t.pumpAndSettle();
    expect(db.list('ls_plans').length, 7);
    expect(db.list('ls_plans').first['title'], 'Circles');
    expect((db.list('ls_plans').first['sessions'] as List).length, 1);
  });

  testWidgets('editor: tapping a session opens its sheet and saves the focus', (t) async {
    await open(t, RoutePaths.lessonPlanEdit('lp_1'));
    await see(t, find.text('Discriminant and nature of roots'));
    await t.tap(find.text('Discriminant and nature of roots'));
    await t.pumpAndSettle();
    expect(find.text('Session 3'), findsWidgets);
    expect(find.text('Save session'), findsOneWidget);
  });

  testWidgets('plan page sends an active plan for review', (t) async {
    await open(t, RoutePaths.lessonPlan('lp_3'));
    expect(find.text('Send for review'), findsOneWidget);
    await t.tap(find.text('Send for review'));
    await t.pumpAndSettle();
    expect((db.byId('ls_plans', 'lp_3')!['review'] as Map)['state'], 'submitted');
    expect(find.text('Send for review'), findsNothing);
    expect(find.text('In review'), findsWidgets);
  });

  testWidgets('lesson view marks a session taught and deletes', (t) async {
    await open(t, RoutePaths.lessonPlan('lp_1'));
    expect(find.text('Quadratic Equations'), findsOneWidget);
    await see(t, find.text('Mark as taught'));
    await t.tap(find.text('Mark as taught').first);
    await t.pumpAndSettle();
    await t.enterText(find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextFormField)), 'Good pace');
    await t.tap(find.widgetWithText(AppButton, 'Mark as taught').last);
    await t.pumpAndSettle();
    final s3 = (db.byId('ls_plans', 'lp_1')!['sessions'] as List)[2] as Map;
    expect((s3['status'], s3['note']), ('taught', 'Good pace'));
    await t.tap(find.byTooltip('More'));
    await t.pumpAndSettle();
    await t.tap(find.text('Delete plan'));
    await t.pumpAndSettle();
    await t.tap(find.text('Delete'));
    await t.pumpAndSettle();
    expect(db.byId('ls_plans', 'lp_1'), isNull);
  });

  testWidgets('tests list actions and create', (t) async {
    await open(t, RoutePaths.tests);
    expect(find.text('Trigonometric Identities & Heights Review'), findsOneWidget);
    await t.tap(find.text('Start Now').first);
    await t.pumpAndSettle();
    expect(db.list('ts_tests').where((x) => x['status'] == 'live').length, 2);
    await t.tap(find.text('Create Test'));
    await t.pumpAndSettle();
    await t.tap(find.text('Finish'));
    await t.pumpAndSettle();
    expect(find.textContaining('Enter a title'), findsOneWidget);
    await t.enterText(find.byType(TextFormField).first, 'Unit Test 5');
    await see(t, find.text('Add Question to Section A'));
    await t.tap(find.text('Add Question to Section A'));
    await t.pumpAndSettle();
    final sheet = find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField));
    await t.enterText(sheet.at(0), '2+2?');
    await t.enterText(sheet.at(2), '4');
    await t.enterText(sheet.at(3), '5');
    // the form keeps every field built now (validation of off-screen fields): tap the sheet's own button
    await t.tap(find.descendant(of: find.byType(BottomSheet), matching: find.text('Add Question')));
    await t.pumpAndSettle();
    await t.ensureVisible(find.text('2+2?', skipOffstage: false));
    await t.pumpAndSettle();
    expect(find.text('2+2?'), findsOneWidget);
    // every field is validated now (it used to be skipped while scrolled away): the default cutoff 18 exceeds the
    // 1-mark total, so it must be brought within the total before the draft saves
    await t.tap(find.text('Save Draft'));
    await t.pumpAndSettle();
    expect(find.text('Max 1', skipOffstage: false), findsWidgets);
    final cutoff = find.descendant(of: find.widgetWithText(AppTextField, 'Pass cutoff (marks)', skipOffstage: false), matching: find.byType(TextFormField, skipOffstage: false));
    await t.ensureVisible(cutoff);
    await t.pumpAndSettle();
    await t.enterText(cutoff, '1');
    await t.pumpAndSettle();
    await t.tap(find.text('Save Draft'));
    await t.pumpAndSettle();
    expect(db.list('ts_tests').first['title'], 'Unit Test 5');
    expect(db.list('ts_tests').first['status'], 'draft');
    expect(db.list('ts_tests').first['nq'], 1);
  });

  testWidgets('edit test saves changes', (t) async {
    await open(t, RoutePaths.testEdit('ts_1'));
    expect(find.text('TEST-MATH10A-04'), findsOneWidget);
    await t.enterText(find.byType(TextFormField).first, 'Trig Review v2');
    await see(t, find.text('Schedule & Security Controls'));
    await t.tap(find.text('Save Changes'));
    await t.pumpAndSettle();
    expect(db.byId('ts_tests', 'ts_1')!['title'], 'Trig Review v2');
    expect(db.byId('ts_tests', 'ts_1')!['status'], 'upcoming');
  });

  testWidgets('results screen lists answer sheets and marks a short answer', (t) async {
    await open(t, RoutePaths.testResults('ts_3'));
    expect(find.text('2/42'), findsOneWidget);
    expect(find.text('1 short answer to mark'), findsOneWidget);
    expect(find.text('Ananya Reddy'), findsOneWidget);
    await t.tap(find.text('Aarav Sharma'));
    await t.pumpAndSettle();
    expect(find.text('A. 1'), findsOneWidget);
    await see(t, find.byKey(const Key('mark-ts_3_stu_101-ts_3_q3-3')));
    await t.tap(find.byKey(const Key('mark-ts_3_stu_101-ts_3_q3-3')));
    await t.pumpAndSettle();
    expect(db.byId('ts_test_results', 'ts_3_stu_101')!['score'], 5);
    expect(db.byId('ts_test_results', 'ts_3_stu_101')!['pending'], 0);
    expect(find.text('Marks saved'), findsOneWidget);
  });

}
