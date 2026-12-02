// Student leave requests (parents apply in the parent app; `student_leaves`, shown as `att_slips`): the page the push
// notification route opens, the exact decision payload the rules allow, and approve / reject from the cards.
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:teacher_app/config/routes/modules/attendance_routes.dart';
import 'package:teacher_app/config/routes/routes.dart';
import 'package:teacher_app/config/routes/routes_config.dart';
import 'package:teacher_app/design_system/design_system.dart';
import 'package:teacher_app/di/global_blocs.dart';
import 'package:teacher_app/di/injection.dart';
import 'package:teacher_app/modules/attendance/repositories/attendance_repository_interface.dart';
import 'package:teacher_app/modules/attendance/screens/student_leaves_screen.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';
import 'helpers/firebase_app.dart';
import 'helpers/pump_app.dart';

/// `student_leaves` keys a teacher's decision may touch (firestore.rules, class teacher only).
const _decisionKeys = {'status', 'decisionNote', 'decidedBy', 'decidedAt', 'updatedAt', 'updatedBy'};

void _quietOverflow() {
  final orig = FlutterError.onError;
  FlutterError.onError = (d) {
    if (!d.exceptionAsString().contains('overflowed')) orig?.call(d);
  };
  addTearDown(() => FlutterError.onError = orig);
}

void main() {
  group('Firestore decision payload', () {
    test(
      'approve and reject send exactly the allowed keys; the parent\'s note never becomes the decision note',
      () async {
        final app = await setUpFirebaseApp(
          extra: {
            'student_leaves': [
              ...schoolFixture()['student_leaves']!,
              {
                'id': 'sl_note',
                'studentId': 'stu_102',
                'classId': 'cls_10B',
                'from': isoDay(3),
                'to': isoDay(3),
                'reason': 'Fever', //
                'note': 'Parent text',
                'status': 'Pending',
                'parentUid': 'par_2',
                'cat': 'leave',
                'type': 'Personal Leave',
              },
            ],
          },
          warm: ['att_slips'],
        );
        final repo = getIt<IAttendanceRepository>();
        await repo.setLeaveSlipStatus('sl_1', 'Approved');
        await repo.setLeaveSlipStatus('sl_note', 'Rejected', note: 'Unit test that day');
        await repo.setLeaveSlipStatus('sl_med', 'Approved');
        await settle();
        final w = writesTo(app.gw, 'student_leaves');
        expect(w.map((e) => e.id), ['sl_1', 'sl_note', 'sl_med']);
        for (final e in w) {
          expect(e.data.keys.toSet(), _decisionKeys, reason: e.id);
          expect((e.data['decidedBy'], e.data['updatedBy']), (fbCtx.staffId, fbCtx.authUid));
        }
        expect((w[0].data['status'], w[0].data['decisionNote']), ('Approved', ''));
        expect((w[1].data['status'], w[1].data['decisionNote']), ('Rejected', 'Unit test that day'));
        expect(w[2].data['decisionNote'], '', reason: 'not the parent\'s text');
      },
    );

    test('only the class teacher decides: a subject teacher\'s class is refused before anything is sent', () async {
      final app = await setUpFirebaseApp(
        extra: {
          'student_leaves': [
            ...schoolFixture()['student_leaves']!,
            // cls_8C: she teaches Physics there, Dr. Myra Sharma is the class teacher
            {
              'id': 'sl_8c',
              'studentId': 'stu_201',
              'classId': 'cls_8C',
              'from': isoDay(1),
              'to': isoDay(1),
              'reason': 'Trip',
              'status': 'Pending',
            },
          ],
        },
        warm: ['att_slips'],
      );
      expect(app.store.byId('att_slips', 'sl_8c'), isNotNull);
      await expectLater(getIt<IAttendanceRepository>().setLeaveSlipStatus('sl_8c', 'Approved'), throwsStateError);
      await settle();
      expect(writesTo(app.gw, 'student_leaves'), isEmpty);
      expect(app.store.byId('att_slips', 'sl_8c')!['status'], 'Pending');
    });
  });

  group('screen', () {
    late LocalDatabaseService db;
    setUp(() async => db = await setUpTestApp());

    Future<void> pump(WidgetTester t) async {
      _quietOverflow();
      await pumpScreen(
        t,
        location: RoutePaths.studentLeaves,
        routes: [
          GoRoute(
            path: RoutePaths.more,
            builder: (_, _) => const Scaffold(body: Text('More stub')),
          ),
          ...attendanceRoutes,
        ],
      );
    }

    Future<void> tap(WidgetTester t, Finder f) async {
      // a snack bar from the previous action may cover the bottom of the list
      final scaffolds = find.byType(Scaffold);
      if (scaffolds.evaluate().isNotEmpty) {
        ScaffoldMessenger.of(t.element(scaffolds.first)).removeCurrentSnackBar();
        await t.pumpAndSettle();
      }
      await t.ensureVisible(f);
      await t.pumpAndSettle();
      await t.tap(f);
      await t.pumpAndSettle();
    }

    testWidgets('the push notification route opens the page in the app router', (t) async {
      _quietOverflow();
      await t.pumpWidget(
        ScreenUtilInit(
          designSize: const Size(390, 844),
          builder: (_, _) => MultiBlocProvider(
            providers: globalBlocProviders(),
            child: MaterialApp.router(theme: AppTheme.light, routerConfig: router),
          ),
        ),
      );
      router.go('/leave-management/students');
      await t.pumpAndSettle();
      expect(find.byType(StudentLeavesScreen), findsOneWidget);
      expect(find.text('Student leave requests'), findsOneWidget);
      router.go(RoutePaths.home);
      await t.pumpAndSettle();
    });

    testWidgets('approve on the card; reject needs a reason; decided tabs show the note', (t) async {
      await pump(t);
      expect(find.text('Pending'), findsWidgets);
      expect(find.text('Ananya Reddy'), findsOneWidget);
      expect(find.text('The class teacher decides this request.'), findsOneWidget, reason: '9-A is not her class');

      await tap(t, find.widgetWithText(AppButton, 'Approve').first); // Ananya (today)
      expect(db.byId('att_slips', 'ls_1')!['status'], 'Approved');
      expect(find.text('Ananya Reddy'), findsNothing);
      expect(find.text('Wedding_Invitation.pdf'), findsOneWidget, reason: 'the parent\'s attachment');

      await tap(t, find.widgetWithText(AppButton, 'Reject').first); // Aditya
      await tap(t, find.widgetWithText(AppButton, 'Reject').last);
      expect(find.text('Please enter a short note'), findsOneWidget);
      expect(db.byId('att_slips', 'ls_3')!['status'], 'Pending');
      await t.enterText(
        find.descendant(of: find.byType(BottomSheet), matching: find.byType(TextField)),
        'Unit test that week',
      );
      await tap(t, find.widgetWithText(AppButton, 'Reject').last);
      expect(db.byId('att_slips', 'ls_3')!['status'], 'Rejected');
      expect(db.byId('att_slips', 'ls_3')!['decisionNote'], 'Unit test that week');

      await tap(t, find.text('Rejected'));
      expect(find.text('Aditya Kapoor'), findsOneWidget);
      expect(find.text('Unit test that week'), findsOneWidget);
      await tap(t, find.text('Approved'));
      expect(find.text('Ananya Reddy'), findsOneWidget);
      expect(find.text('Get well soon. Notes will be shared on the class group.'), findsOneWidget);
    });

    testWidgets('class filter and empty state', (t) async {
      await pump(t);
      await tap(t, find.text('Class 9-A'));
      expect(find.text('Ananya Reddy'), findsNothing);
      expect(find.text('The class teacher decides this request.'), findsOneWidget);
      await tap(t, find.text('Rejected'));
      expect(find.text('No rejected requests'), findsOneWidget);
    });

    testWidgets('a card opens the leave slip detail', (t) async {
      await pump(t);
      await tap(t, find.text('Ananya Reddy'));
      expect(find.text('Leave Slip'), findsOneWidget);
    });
  });
}
