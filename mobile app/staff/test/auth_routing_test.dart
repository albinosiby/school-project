import 'dart:async';
import 'dart:convert';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/config/routes/routes.dart';
import 'package:staff_app/config/routes/routes_config.dart';
import 'package:staff_app/constants/app_constants.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/design_system/design_system.dart';
import 'package:staff_app/di/injection.dart';
import 'package:staff_app/modules/auth/bloc/auth_bloc.dart';
import 'package:staff_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:staff_app/modules/institutions/repositories/institution_repository_interface.dart';
import 'package:staff_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:staff_app/utils/exceptions/app_exception.dart';
import 'package:staff_app/utils/services/firebase/staff_session.dart';
import 'package:staff_app/utils/services/local_storage_service.dart';
import 'helpers/test_app.dart';

List<String> dockLabels(WidgetTester tester) => tester.widget<AppDock>(find.byType(AppDock)).items.map((i) => i.label).toList();

/// The school of the fake `users/{uid}` docs ([officeUserDoc], [helperUserDoc]) and another one.
const sch1 = Institution(id: 'sch_1', name: 'Greenfield International School', city: 'New Delhi', board: 'CBSE');
const otherSchool = Institution(id: 'sch_other', name: 'Delhi Public School', city: 'Bengaluru', board: 'CBSE');
const otherSchoolMessage = 'This account is not registered at Delhi Public School. Pick the right school and try again.';

final demoOtherSchool = LocalInstitutionRepository.demo.firstWhere((i) => i.id == 'sch_delhi_public');

/// A school directory whose fetch the test controls.
class _Directory extends CachedInstitutionRepository {
  _Directory(super.storage, this.load);
  final Future<List<Institution>> Function() load;
  int calls = 0;
  @override
  Future<List<Institution>> fetch() {
    calls++;
    return load();
  }
}

void _replaceDirectory(CachedInstitutionRepository repo) {
  getIt.unregister<IInstitutionRepository>();
  getIt.registerSingleton<IInstitutionRepository>(repo);
}

void main() {
  group('Firebase sign-in routes by users/{uid}.role and checks the school', () {
    Future<(FirebaseAuthRepository, MockFirebaseAuth)> repoFor(Map<String, dynamic> userDoc, {bool signedIn = false}) async {
      final db = FakeFirebaseFirestore();
      await db.collection('users').doc('u1').set(userDoc);
      final auth = MockFirebaseAuth(signedIn: signedIn, mockUser: MockUser(uid: 'u1', email: 'x@greenfield.edu'));
      return (FirebaseAuthRepository(StaffSession(db: db, auth: auth)), auth);
    }

    test('role staff gets the office experience', () async {
      final (repo, _) = await repoFor(officeUserDoc);
      final u = await repo.signIn(school: sch1, email: 'meera.office@greenfield.edu', password: 'pw');
      expect(u.role, StaffRole.office);
      expect(u.staffId, 'stf_041');
      expect(u.designation, 'Office Staff');
    });

    test('role attendant gets the bus helper experience', () async {
      final (repo, _) = await repoFor(helperUserDoc);
      final u = await repo.signIn(school: sch1, email: 'sunita.devi@greenfield.edu', password: 'pw');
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
        await expectLater(
          repo.signIn(school: sch1, email: 'x@greenfield.edu', password: 'pw'),
          throwsA(isA<AppException>().having((e) => e.message, 'message', message)),
        );
        expect(auth.currentUser, isNull);
      });
    }

    test('a staff login without staffId is refused', () async {
      final (repo, auth) = await repoFor({'schoolId': 'sch_1', 'role': 'staff'});
      await expectLater(repo.signIn(school: sch1, email: 'x@greenfield.edu', password: 'pw'), throwsA(isA<AppException>()));
      expect(auth.currentUser, isNull);
    });

    for (final (label, doc) in [('office', officeUserDoc), ('helper', helperUserDoc)]) {
      test('a $label login of another school is signed out with the reason', () async {
        final (repo, auth) = await repoFor(doc);
        await expectLater(
          repo.signIn(school: otherSchool, email: 'x@greenfield.edu', password: 'pw'),
          throwsA(isA<AppException>().having((e) => e.message, 'message', otherSchoolMessage).having((e) => e.statusCode, 'status', 403)),
        );
        expect(auth.currentUser, isNull);
        expect(await repo.restore(), isNull);
      });
    }

    test('a restored session is not checked against a school', () async {
      final (repo, auth) = await repoFor(officeUserDoc, signedIn: true);
      final u = await repo.restore();
      expect(u?.schoolId, 'sch_1');
      expect(auth.currentUser, isNotNull);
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
    Future<void> typeSchool(WidgetTester tester, String q) async {
      await tester.enterText(find.byKey(const Key('school-search')), q);
      await tester.pumpAndSettle();
    }

    testWidgets('search the school, pick a suggestion, see the chosen card; Sign in needs a school first', (tester) async {
      await setUpDemoApp();
      await pumpApp(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      expect(find.byKey(const Key('login-school')), findsNothing);
      // no suggestions until something is typed
      expect(find.byKey(const Key('school-suggestions')), findsNothing);

      // search by city, then a miss, then by board
      await typeSchool(tester, 'pune');
      expect(find.byKey(const ValueKey('school-sch_vidya_niketan')), findsOneWidget);
      expect(find.byKey(const ValueKey('school-${DemoStore.schoolId}')), findsNothing);
      await typeSchool(tester, 'zzz');
      expect(find.byKey(const Key('school-no-match')), findsOneWidget);
      await typeSchool(tester, 'cbse');
      expect(find.byKey(const ValueKey('school-${DemoStore.schoolId}')), findsOneWidget);
      expect(find.byKey(const ValueKey('school-sch_st_marys')), findsNothing);
      expect(find.text('New Delhi • CBSE'), findsOneWidget);

      // Sign in without a school: refused, the school field is flagged
      await typeSchool(tester, '');
      await tester.enterText(find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)), DemoStore.officeEmail);
      await tester.enterText(find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)), DemoStore.password);
      await tester.tap(find.byKey(const Key('sign_in')));
      await tester.pumpAndSettle();
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
      expect(find.text('Welcome back'), findsOneWidget);

      // pick the school: the search box becomes the chosen card and the school is remembered
      await typeSchool(tester, 'green');
      await tester.tap(find.byKey(const ValueKey('school-${DemoStore.schoolId}')));
      await tester.pumpAndSettle();
      expect(find.text('Search and pick your school first'), findsNothing);
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(DemoStore.schoolName)), findsOneWidget);
      expect(getIt<IInstitutionRepository>().chosen, demoSchool);

      await tester.tap(find.byKey(const Key('sign_in')));
      await tester.pumpAndSettle();
      expect(getIt<AuthBloc>().state.user?.role, StaffRole.office);
      expect(find.text('Good morning, Meera'), findsOneWidget);
    });

    testWidgets('a remembered school is filled in; Change opens the search to pick another', (tester) async {
      await setUpDemoApp(school: demoSchool);
      await pumpApp(tester);
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(DemoStore.schoolName)), findsOneWidget);

      await tester.tap(find.byKey(const Key('login-change-school')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('login-school')), findsNothing);
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      await typeSchool(tester, 'delhi public');
      await tester.tap(find.byKey(ValueKey('school-${demoOtherSchool.id}')));
      await tester.pumpAndSettle();
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(demoOtherSchool.name)), findsOneWidget);
      expect(getIt<IInstitutionRepository>().chosen, demoOtherSchool);
    });

    testWidgets('signing in to the wrong school shows the reason and stays signed out', (tester) async {
      await setUpDemoApp(school: demoOtherSchool);
      await pumpApp(tester);
      await signInDemo(tester, DemoStore.officeEmail);
      expect(find.byKey(const Key('login-error')), findsOneWidget);
      expect(find.text('This account is not registered at ${demoOtherSchool.name}. Pick the right school and try again.'), findsOneWidget);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
      expect(find.text('Welcome back'), findsOneWidget);

      // changing school clears the message; the right school signs in
      await tester.tap(find.byKey(const Key('login-change-school')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsNothing);
      await pickSchool(tester);
      await tester.tap(find.byKey(const Key('sign_in')));
      await tester.pumpAndSettle();
      expect(getIt<AuthBloc>().state.isAuthenticated, isTrue);
      expect(find.text('Good morning, Meera'), findsOneWidget);
    });

    testWidgets('the saved school list is searchable at once while the fresh one loads (and stays when it fails)', (tester) async {
      await setUpDemoApp();
      await getIt<LocalStorageService>().setString(AppConstants.institutionsCacheKey, jsonEncode([demoSchool.toJson()]));
      final gate = Completer<List<Institution>>();
      _replaceDirectory(_Directory(getIt(), () => gate.future));
      await pumpApp(tester);
      await tester.enterText(find.byKey(const Key('school-search')), 'school');
      await tester.pump();
      expect(find.byKey(const ValueKey('school-${DemoStore.schoolId}')), findsOneWidget);
      expect(find.byKey(ValueKey('school-${demoOtherSchool.id}')), findsNothing);

      // the fresh list fails: the saved one stays on screen
      gate.completeError(AppException(message: 'No internet connection. Check your network and try again.'));
      await tester.pumpAndSettle();
      expect(find.byKey(const ValueKey('school-${DemoStore.schoolId}')), findsOneWidget);
      expect(find.byKey(const Key('school-error')), findsNothing);
    });

    testWidgets('with nothing saved, a failed load shows the reason and Retry loads again', (tester) async {
      await setUpDemoApp();
      var gate = Completer<List<Institution>>();
      final repo = _Directory(getIt(), () => gate.future);
      _replaceDirectory(repo);
      await pumpApp(tester);
      await tester.enterText(find.byKey(const Key('school-search')), 'school');
      await tester.pump();
      expect(find.byKey(const Key('school-loading')), findsOneWidget);

      gate.completeError(AppException(message: 'No internet connection. Check your network and try again.'));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('school-error')), findsOneWidget);
      expect(find.text('No internet connection. Check your network and try again.'), findsOneWidget);

      gate = Completer()..complete(LocalInstitutionRepository.demo);
      await tester.tap(find.text('Retry'));
      await tester.pumpAndSettle();
      expect(repo.calls, 2);
      expect(find.byKey(ValueKey('school-${demoOtherSchool.id}')), findsOneWidget);
      expect(getIt<LocalStorageService>().getString(AppConstants.institutionsCacheKey), isNotNull);
    });

    testWidgets('office staff land on Home with Attendance and Leave tabs', (tester) async {
      await setUpDemoApp();
      await pumpApp(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      await signInDemo(tester, DemoStore.officeEmail);
      expect(getIt<AuthBloc>().state.user?.role, StaffRole.office);
      expect(find.text('Good morning, Meera'), findsOneWidget);
      expect(dockLabels(tester), ['Home', 'Attendance', 'Leave', 'Profile']);
    });

    testWidgets('bus helpers land on Home with Bus and Students tabs', (tester) async {
      await setUpDemoApp();
      await pumpApp(tester);
      await signInDemo(tester, DemoStore.helperEmail);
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
        await signInDemo(tester, email);
        expect(find.text(message), findsOneWidget);
        expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
        expect(find.text('Welcome back'), findsOneWidget);
      });
    }

    testWidgets('sign out returns to sign-in with the school still remembered', (tester) async {
      await setUpDemoApp(signedInUid: 'uid_meera', school: demoSchool);
      await pumpApp(tester, location: '/profile');
      await tester.scrollUntilVisible(find.byKey(const Key('sign_out')), 200, scrollable: find.byType(Scrollable).last);
      await tester.drag(find.byType(Scrollable).last, const Offset(0, -300));
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('sign_out')));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Sign out').last);
      await tester.pumpAndSettle();
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(DemoStore.schoolName)), findsOneWidget);
    });
  });
}
