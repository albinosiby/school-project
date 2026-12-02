import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/config/routes/routes.dart';
import 'package:staff_app/config/routes/routes_config.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/design_system/design_system.dart';
import 'package:staff_app/di/injection.dart';
import 'package:staff_app/modules/auth/bloc/auth_bloc.dart';
import 'package:staff_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:staff_app/utils/exceptions/app_exception.dart';
import 'package:staff_app/utils/services/firebase/staff_session.dart';
import 'helpers/test_app.dart';

List<String> dockLabels(WidgetTester tester) => tester.widget<AppDock>(find.byType(AppDock)).items.map((i) => i.label).toList();

void main() {
  group('Firebase sign-in routes by users/{uid}.role', () {
    Future<(FirebaseAuthRepository, MockFirebaseAuth)> repoFor(Map<String, dynamic> userDoc) async {
      final db = FakeFirebaseFirestore();
      await db.collection('users').doc('u1').set(userDoc);
      final auth = MockFirebaseAuth(mockUser: MockUser(uid: 'u1', email: 'x@greenfield.edu'));
      return (FirebaseAuthRepository(StaffSession(db: db, auth: auth)), auth);
    }

    test('role staff gets the office experience', () async {
      final (repo, _) = await repoFor(officeUserDoc);
      final u = await repo.signIn('meera.office@greenfield.edu', 'pw');
      expect(u.role, StaffRole.office);
      expect(u.staffId, 'stf_041');
      expect(u.designation, 'Office Staff');
    });

    test('role attendant gets the bus helper experience', () async {
      final (repo, _) = await repoFor(helperUserDoc);
      final u = await repo.signIn('sunita.devi@greenfield.edu', 'pw');
      expect(u.role, StaffRole.helper);
      expect(u.crewId, 'crw_002');
      expect(u.staffId, 'stf_088');
    });

    for (final (role, message) in [
      ('teacher', 'Teachers use the Edvio Teacher app'),
      ('driver', 'Drivers use the Edvio Driver app'),
      ('parent', 'This app is for school staff'),
      ('admin', 'This app is for school staff'),
    ]) {
      test('role $role is refused and signed out', () async {
        final (repo, auth) = await repoFor({'schoolId': 'sch_1', 'role': role, 'staffId': 'stf_9', 'crewId': 'crw_9'});
        await expectLater(repo.signIn('x@greenfield.edu', 'pw'), throwsA(isA<AppException>().having((e) => e.message, 'message', message)));
        expect(auth.currentUser, isNull);
      });
    }

    test('a staff login without staffId is refused', () async {
      final (repo, auth) = await repoFor({'schoolId': 'sch_1', 'role': 'staff'});
      await expectLater(repo.signIn('x@greenfield.edu', 'pw'), throwsA(isA<AppException>()));
      expect(auth.currentUser, isNull);
    });
  });

  group('router guard and push routes', () {
    const office = AuthState(status: AuthStatus.authenticated, user: StaffUser(uid: 'u', email: '', name: 'M', schoolId: 's', role: StaffRole.office, staffId: 'stf'));
    const helper = AuthState(status: AuthStatus.authenticated, user: StaffUser(uid: 'u', email: '', name: 'S', schoolId: 's', role: StaffRole.helper, crewId: 'crw'));

    test('signed-out users go to sign-in; office staff never see bus screens', () {
      expect(authRedirect(const AuthState(status: AuthStatus.unauthenticated), '/home'), RoutePaths.login);
      expect(authRedirect(office, '/login'), RoutePaths.home);
      expect(authRedirect(office, '/bus'), RoutePaths.home);
      expect(authRedirect(office, '/bus/trips/2026-12-02_bus_01_pickup'), RoutePaths.home);
      expect(authRedirect(office, '/students'), RoutePaths.home);
      expect(authRedirect(office, '/leave'), isNull);
      expect(authRedirect(helper, '/bus'), isNull);
      expect(authRedirect(helper, '/attendance'), isNull);
    });

    test('push data.route: known routes open, anything else falls back to /notifications', () {
      for (final r in ['/home', '/attendance', '/leave', '/notices', '/notices/ntc_5', '/notifications', '/bus', '/bus/trips/2026-12-02_bus_01_pickup']) {
        expect(RoutePaths.pushTarget(r), r);
      }
      for (final r in [null, '', '/circulars', '/leave-management', '/home/track', 'https://evil.example', '/notices/a/b']) {
        expect(RoutePaths.pushTarget(r), RoutePaths.notifications);
      }
    });
  });

  group('sign-in screen (demo backend)', () {
    Future<void> signIn(WidgetTester tester, String email) async {
      await tester.enterText(find.byType(TextFormField).at(0), email);
      await tester.enterText(find.byType(TextFormField).at(1), DemoStore.password);
      await tester.tap(find.byKey(const Key('sign_in')));
      await tester.pumpAndSettle();
    }

    testWidgets('office staff land on Home with Attendance and Leave tabs', (tester) async {
      await setUpDemoApp();
      await pumpApp(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      await tester.tap(find.byKey(const Key('demo_office')));
      await tester.pumpAndSettle();
      expect(getIt<AuthBloc>().state.user?.role, StaffRole.office);
      expect(find.text('Good morning, Meera'), findsOneWidget);
      expect(dockLabels(tester), ['Home', 'Attendance', 'Leave', 'Profile']);
    });

    testWidgets('bus helpers land on Home with Bus and Students tabs', (tester) async {
      await setUpDemoApp();
      await pumpApp(tester);
      await signIn(tester, DemoStore.helperEmail);
      expect(getIt<AuthBloc>().state.user?.role, StaffRole.helper);
      expect(find.text('Good morning, Sunita'), findsOneWidget);
      expect(dockLabels(tester), ['Home', 'Bus', 'Students', 'Profile']);
    });

    for (final (email, message) in [
      (DemoStore.teacherEmail, 'Teachers use the Edvio Teacher app'),
      (DemoStore.driverEmail, 'Drivers use the Edvio Driver app'),
      (DemoStore.parentEmail, 'This app is for school staff'),
      (DemoStore.adminEmail, 'This app is for school staff'),
    ]) {
      testWidgets('$email is refused with "$message"', (tester) async {
        await setUpDemoApp();
        await pumpApp(tester);
        await signIn(tester, email);
        expect(find.text(message), findsOneWidget);
        expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
        expect(find.text('Welcome back'), findsOneWidget);
      });
    }

    testWidgets('sign out returns to sign-in', (tester) async {
      await setUpDemoApp(signedInUid: 'uid_meera');
      await pumpApp(tester, location: '/profile');
      await tester.scrollUntilVisible(find.byKey(const Key('sign_out')), 200, scrollable: find.byType(Scrollable).last);
      await tester.drag(find.byType(Scrollable).last, const Offset(0, -300));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('sign_out')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sign out').last);
      await tester.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
    });
  });
}
