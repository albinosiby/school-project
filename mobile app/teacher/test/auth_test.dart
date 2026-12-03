import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:teacher_app/config/routes/routes.dart';
import 'package:teacher_app/config/routes/routes_config.dart';
import 'package:teacher_app/constants/app_constants.dart';
import 'package:teacher_app/modules/auth/bloc/auth_bloc.dart';
import 'package:teacher_app/modules/auth/bloc/auth_events.dart';
import 'package:teacher_app/modules/auth/bloc/auth_states.dart';
import 'package:teacher_app/modules/auth/models/auth_models.dart';
import 'package:teacher_app/modules/auth/repositories/auth_repository_interface.dart';
import 'package:teacher_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:teacher_app/modules/auth/repositories/local_auth_repository.dart';
import 'package:teacher_app/modules/auth/screens/login_screen.dart';
import 'package:teacher_app/modules/institutions/bloc/institution_bloc.dart';
import 'package:teacher_app/modules/institutions/repositories/institution_repository_interface.dart';
import 'package:teacher_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';
import 'package:teacher_app/utils/services/local_storage_service.dart';

/// The demo teacher's school in the local school directory, and another one the account is not registered at.
final _school = LocalInstitutionRepository.demoSchool;
final _otherSchool = LocalInstitutionRepository.demo.firstWhere((i) => i.id == 'sch_delhi_public');

const _teacher = AuthUser(
  uid: 'u1',
  email: 'anita.sharma@greenfield.edu',
  name: 'Anita',
  schoolId: LocalAuthRepository.schoolId,
  staffId: 'stf_025',
);

/// Sign-in that, like the Firebase repository, only accepts the demo teacher's own school ([_school]).
class FakeAuthRepo implements IAuthRepository {
  FakeAuthRepo({this.session});
  AuthUser? session;
  bool signedOut = false;
  String? lastSchoolId;
  @override
  AuthUser? get currentUser => session;
  @override
  Future<AuthUser?> restoreSession() async => session;

  AuthUser _at(String schoolId) {
    lastSchoolId = schoolId;
    if (schoolId != _teacher.schoolId) {
      signedOut = true;
      throw AuthFailure(otherSchoolMessage(LocalInstitutionRepository.demo.firstWhere((i) => i.id == schoolId).name));
    }
    return session = _teacher;
  }

  @override
  Future<AuthUser> signIn({required String schoolId, required String email, required String password}) async {
    if (password == 'bad') throw const AuthFailure('Incorrect email or password.');
    if (email.startsWith('parent')) throw const AuthFailure('This app is for teachers.');
    return _at(schoolId);
  }

  /// 'cancel' | 'unregistered' | 'ok'
  String google = 'ok';
  @override
  Future<AuthUser> signInWithGoogle({required String schoolId}) async {
    if (google == 'cancel') throw const AuthCancelled();
    if (google == 'unregistered') throw const AuthFailure('x@gmail.com is not registered as a teacher.');
    return _at(schoolId);
  }

  @override
  Future<void> sendPasswordReset(String email) async {}
  @override
  Future<void> signOut() async {
    signedOut = true;
    session = null;
  }
}

/// The login page with its BLoCs: [school] was picked on a previous visit (remembered on the device).
Future<({AuthBloc auth, InstitutionBloc schools, IInstitutionRepository directory})> _pumpLogin(
  WidgetTester tester, {
  FakeAuthRepo? repo,
  Institution? school,
}) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  SharedPreferences.setMockInitialValues({if (school != null) AppConstants.chosenInstitutionKey: jsonEncode(school.toJson())});
  final storage = LocalStorageService();
  await storage.init();
  final directory = LocalInstitutionRepository(storage);
  final auth = AuthBloc(repo ?? FakeAuthRepo());
  final schools = InstitutionBloc(directory)..add(const InstitutionsRequested());
  addTearDown(auth.close);
  addTearDown(schools.close);
  await tester.pumpWidget(ScreenUtilInit(
    designSize: const Size(390, 844),
    builder: (_, _) => MultiBlocProvider(
      providers: [BlocProvider.value(value: auth), BlocProvider.value(value: schools)],
      child: const MaterialApp(home: LoginScreen()),
    ),
  ));
  await tester.pumpAndSettle();
  return (auth: auth, schools: schools, directory: directory);
}

Future<void> _typeSchool(WidgetTester t, String q) async {
  await t.enterText(find.byKey(const Key('school-search')), q);
  await t.pumpAndSettle();
}

Future<void> _fillCredentials(WidgetTester t, {String email = 'a@b.co', String password = 'pw'}) async {
  await t.enterText(find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)), email);
  await t.enterText(find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)), password);
}

Future<void> _tapSubmit(WidgetTester t, [Key key = const Key('login-submit')]) async {
  await t.ensureVisible(find.byKey(key));
  await t.tap(find.byKey(key));
  await t.pumpAndSettle();
}

void main() {
  test('validators', () {
    expect(AuthValidators.email(''), isNotNull);
    expect(AuthValidators.email('abc'), isNotNull);
    expect(AuthValidators.email('a@b.co'), isNull);
    expect(AuthValidators.password(''), isNotNull);
    expect(AuthValidators.password('x'), isNull);
  });

  test('firebase error codes become friendly messages', () {
    expect(authMessage('wrong-password'), contains('Incorrect'));
    expect(authMessage('network-request-failed'), contains('internet'));
  });

  group('users/{uid} check after Firebase sign-in', () {
    const ok = {'schoolId': 'sch_1', 'role': 'teacher', 'staffId': 'stf_025'};
    test('a teacher of the picked school is let in', () {
      expect(FirebaseAuthRepository.refusal(ok, schoolId: 'sch_1', schoolName: 'Greenfield'), isNull);
      // session restore has no picked school: the account's own school counts
      expect(FirebaseAuthRepository.refusal(ok), isNull);
    });
    test('an account of another school is refused with the picked school named', () {
      final r = FirebaseAuthRepository.refusal(ok, schoolId: 'sch_2', schoolName: 'Delhi Public School');
      expect(r?.message, 'This account is not registered at Delhi Public School. Pick the right school and try again.');
      expect(
        FirebaseAuthRepository.refusal(ok, schoolId: 'sch_2')?.message,
        'This account is not registered at the school you picked. Pick the right school and try again.',
      );
    });
    test('missing document, other roles and no staff profile are refused', () {
      expect(FirebaseAuthRepository.refusal(null, schoolId: 'sch_1')?.message, contains('not linked to a school'));
      expect(FirebaseAuthRepository.refusal({...ok, 'role': 'admin'}, schoolId: 'sch_1')?.message, contains('administrator'));
      expect(FirebaseAuthRepository.refusal({...ok, 'role': 'parent'}, schoolId: 'sch_1')?.message, contains('a parent'));
      expect(FirebaseAuthRepository.refusal({'schoolId': 'sch_1', 'role': 'teacher'}, schoolId: 'sch_1')?.message, contains('no staff profile'));
    });
  });

  test('local backend: the demo teacher signs in at the demo school only', () async {
    final repo = LocalAuthRepository(LocalDatabaseService.memory({
      'me': [{'id': 'me', 'email': 'anita.sharma@greenfield.edu', 'name': 'Anita'}],
    }));
    final me = await repo.signIn(schoolId: _school.id, email: 'anita.sharma@greenfield.edu', password: 'pw');
    expect(me.schoolId, _school.id);
    expect(
      () => repo.signInWithGoogle(schoolId: _otherSchool.id),
      throwsA(isA<AuthFailure>().having((f) => f.message, 'message', contains('not registered at'))),
    );
    expect(LocalInstitutionRepository.demo, contains(_school));
  });

  group('login page', () {
    testWidgets('search the school, pick a suggestion, then sign in; Sign in needs a school first', (t) async {
      final repo = FakeAuthRepo();
      final app = await _pumpLogin(t, repo: repo);
      expect(find.text('Sign in'), findsOneWidget);
      expect(find.text('Continue with Google'), findsOneWidget);
      expect(find.text('Sign up'), findsNothing);
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      expect(find.byKey(const Key('login-school')), findsNothing);
      // no suggestions until something is typed
      expect(find.byKey(const Key('school-suggestions')), findsNothing);

      // search by city, then a miss, then by board
      await _typeSchool(t, 'pune');
      expect(find.byKey(const ValueKey('school-sch_vidya_niketan')), findsOneWidget);
      expect(find.byKey(ValueKey('school-${_school.id}')), findsNothing);
      await _typeSchool(t, 'zzz');
      expect(find.byKey(const Key('school-no-match')), findsOneWidget);
      await _typeSchool(t, 'cbse');
      expect(find.byKey(const ValueKey('school-sch_st_marys')), findsNothing);
      expect(find.text('New Delhi • CBSE'), findsOneWidget);

      // Sign in is refused without a school
      await _fillCredentials(t);
      await _tapSubmit(t);
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(app.auth.state.signedIn, isFalse);
      expect(repo.lastSchoolId, isNull);

      // pick the school: the search box becomes the chosen-school card and the choice is remembered
      await _typeSchool(t, 'green');
      await t.tap(find.byKey(ValueKey('school-${_school.id}')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(_school.name)), findsOneWidget);
      expect(find.text('Search and pick your school first'), findsNothing);
      expect(app.directory.chosen, _school);

      await _tapSubmit(t);
      expect(app.auth.state.signedIn, isTrue);
      expect(repo.lastSchoolId, _school.id);
    });

    testWidgets('Continue with Google needs a school, then signs in to it', (t) async {
      final repo = FakeAuthRepo();
      final app = await _pumpLogin(t, repo: repo);
      await _tapSubmit(t, const Key('google_sign_in'));
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(app.auth.state.signedIn, isFalse);

      await _typeSchool(t, 'greenfield');
      await t.tap(find.byKey(ValueKey('school-${_school.id}')));
      await t.pumpAndSettle();
      await _tapSubmit(t, const Key('google_sign_in'));
      expect(app.auth.state.signedIn, isTrue);
      expect(repo.lastSchoolId, _school.id);
    });

    testWidgets('a remembered school is filled in; Change opens the search to pick another', (t) async {
      final app = await _pumpLogin(t, school: _school);
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(_school.name)), findsOneWidget);

      await t.tap(find.byKey(const Key('login-change-school')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-school')), findsNothing);
      await _typeSchool(t, 'delhi public');
      await t.tap(find.byKey(ValueKey('school-${_otherSchool.id}')));
      await t.pumpAndSettle();
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(_otherSchool.name)), findsOneWidget);
      expect(app.directory.chosen, _otherSchool);
    });

    testWidgets('an account of another school is signed out again with the reason', (t) async {
      final repo = FakeAuthRepo();
      final app = await _pumpLogin(t, repo: repo, school: _otherSchool);
      await _fillCredentials(t);
      await _tapSubmit(t);
      expect(app.auth.state.signedIn, isFalse);
      expect(repo.signedOut, isTrue);
      expect(find.byKey(const Key('login-error')), findsOneWidget);
      expect(find.text('This account is not registered at ${_otherSchool.name}. Pick the right school and try again.'), findsOneWidget);

      // changing the school clears the message
      await t.tap(find.byKey(const Key('login-change-school')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsNothing);
      await _typeSchool(t, 'greenfield');
      await t.tap(find.byKey(ValueKey('school-${_school.id}')));
      await t.pumpAndSettle();
      await _tapSubmit(t);
      expect(app.auth.state.signedIn, isTrue);
    });
  });

  group('Google sign-in', () {
    test('registered teacher signs in', () async {
      final b = AuthBloc(FakeAuthRepo())..add(AuthGoogleSignInRequested(_school.id));
      final s = await b.stream.firstWhere((s) => s.signedIn);
      expect(s.user!.staffId, 'stf_025');
      await b.close();
    });
    test('closing the picker is silent', () async {
      final b = AuthBloc(FakeAuthRepo()..google = 'cancel')..add(AuthGoogleSignInRequested(_school.id));
      final s = await b.stream.firstWhere((s) => s.status == AuthStatus.unauthenticated);
      expect(s.error, isNull);
      await b.close();
    });
    test('an unregistered Google account gets a clear error', () async {
      final b = AuthBloc(FakeAuthRepo()..google = 'unregistered')..add(AuthGoogleSignInRequested(_school.id));
      final s = await b.stream.firstWhere((s) => s.status == AuthStatus.unauthenticated);
      expect(s.error, contains('not registered'));
      await b.close();
    });
    test('friendly message when the email already uses a password', () {
      expect(authMessage('account-exists-with-different-credential'), contains('password'));
    });
  });

  group('AuthBloc', () {
    test('restores a saved session', () async {
      final b = AuthBloc(FakeAuthRepo(session: _teacher))..add(const AuthStarted());
      expect((await b.stream.first).status, AuthStatus.authenticated);
      await b.close();
    });
    test('no session -> unauthenticated; sign in ok', () async {
      final b = AuthBloc(FakeAuthRepo())..add(const AuthStarted());
      expect((await b.stream.first).status, AuthStatus.unauthenticated);
      b.add(AuthSignInRequested(schoolId: _school.id, email: 'a@b.co', password: 'pw'));
      final s = await b.stream.firstWhere((s) => s.signedIn);
      expect(s.user!.staffId, 'stf_025');
      await b.close();
    });
    test('wrong password, non-teacher accounts and the wrong school show the message', () async {
      final b = AuthBloc(FakeAuthRepo());
      b.add(AuthSignInRequested(schoolId: _school.id, email: 'a@b.co', password: 'bad'));
      var s = await b.stream.firstWhere((s) => s.error != null);
      expect(s.status, AuthStatus.unauthenticated);
      expect(s.error, 'Incorrect email or password.');
      b.add(AuthSignInRequested(schoolId: _school.id, email: 'parent@b.co', password: 'pw'));
      s = await b.stream.firstWhere((s) => s.error == 'This app is for teachers.');
      expect(s.signedIn, isFalse);
      b.add(AuthSignInRequested(schoolId: _otherSchool.id, email: 'a@b.co', password: 'pw'));
      s = await b.stream.firstWhere((s) => s.error != null && s.error!.contains('not registered at'));
      expect(s.error, contains(_otherSchool.name));
      expect(s.signedIn, isFalse);
      await b.close();
    });
    test('password reset notice, then sign out', () async {
      final repo = FakeAuthRepo(session: _teacher);
      final b = AuthBloc(repo)..add(const AuthStarted());
      await b.stream.first;
      b.add(const AuthPasswordResetRequested('a@b.co'));
      expect((await b.stream.firstWhere((s) => s.notice != null)).notice, contains('a@b.co'));
      b.add(const AuthSignOutRequested());
      await b.stream.firstWhere((s) => s.status == AuthStatus.unauthenticated && s.notice == null);
      expect(repo.signedOut, isTrue);
      await b.close();
    });
  });

  group('auth redirect', () {
    const out = AuthState(status: AuthStatus.unauthenticated);
    const inn = AuthState(status: AuthStatus.authenticated, user: _teacher);
    test('signed out goes to login, signed in leaves it', () {
      expect(authRedirect(out, RoutePaths.home, enabled: true), RoutePaths.login);
      expect(authRedirect(out, RoutePaths.forgotPassword, enabled: true), isNull);
      expect(authRedirect(inn, RoutePaths.login, enabled: true), RoutePaths.home);
      expect(authRedirect(inn, RoutePaths.tasks, enabled: true), isNull);
    });
    test('guard is off for the local backend', () {
      expect(authRedirect(out, RoutePaths.home, enabled: false), isNull);
    });
  });
}
