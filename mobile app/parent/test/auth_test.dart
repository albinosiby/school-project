import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/config/routes/routes_config.dart';
import 'package:parent_app/constants/app_constants.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/modules/auth/bloc/auth_bloc.dart';
import 'package:parent_app/modules/auth/repositories/auth_demo_data.dart';
import 'package:parent_app/modules/auth/repositories/auth_repository_interface.dart';
import 'package:parent_app/modules/auth/repositories/mock_auth_repository.dart';
import 'package:parent_app/modules/auth/screens/login_screen.dart';
import 'package:parent_app/modules/family/bloc/family_bloc.dart';
import 'package:parent_app/modules/family/models/family_models.dart';
import 'package:parent_app/modules/institutions/bloc/institution_bloc.dart';
import 'package:parent_app/modules/institutions/repositories/institution_repository_interface.dart';
import 'package:parent_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:parent_app/utils/exceptions/app_exception.dart';
import 'package:parent_app/utils/services/local_storage_service.dart';
import 'helpers/pump_app.dart';

/// Location of the top-most page (pushed pages included).
String _location(WidgetTester t) {
  final config = GoRouter.of(t.element(find.byType(Overlay).first)).routerDelegate.currentConfiguration;
  return config.last.matchedLocation;
}

/// Types [q] into the school search box of sign-in.
Future<void> _typeSchool(WidgetTester t, String q) async {
  await t.enterText(find.byKey(const Key('school-search')), q);
  await t.pumpAndSettle();
}

Future<AuthState> _next(AuthBloc b, bool Function(AuthState) test) => b.stream.firstWhere(test);

final _otherSchool = LocalInstitutionRepository.demo.firstWhere((i) => i.id == 'sch_delhi_public');

/// A school directory whose fetch the test controls.
class _Directory extends CachedInstitutionRepository {
  _Directory(super.storage, this.load);
  Future<List<Institution>> Function() load;
  int calls = 0;
  @override
  Future<List<Institution>> fetch() {
    calls++;
    return load();
  }
}

/// Sign-in whose Google picker is closed by the guardian.
class _CancelledGoogle extends MockAuthRepository {
  _CancelledGoogle(super.storage);
  @override
  Future<Guardian?> signInWithGoogle({required String schoolId}) async => null;
}

Future<void> _replaceDirectory(CachedInstitutionRepository repo) async {
  getIt.unregister<IInstitutionRepository>();
  getIt.registerSingleton<IInstitutionRepository>(repo);
}

void main() {
  group('school directory (stale-while-revalidate)', () {
    test('first start: fetched, saved on the device; next start shows the saved list first', () async {
      await setUpTestApp();
      final storage = getIt<LocalStorageService>();
      final repo = _Directory(storage, () async => LocalInstitutionRepository.demo);
      expect(await repo.watchInstitutions().toList(), [LocalInstitutionRepository.demo]);
      expect(storage.getString(AppConstants.institutionsCacheKey), isNotNull);

      // the directory changed: saved list first, then the fresh one
      final renamed = [LocalInstitutionRepository.demo.first, demoSchool];
      repo.load = () async => renamed;
      expect(await repo.watchInstitutions().toList(), [LocalInstitutionRepository.demo, renamed]);

      // same list again: shown once
      expect(await repo.watchInstitutions().toList(), [renamed]);
    });

    test('a failed refresh keeps the saved list; with nothing saved the error surfaces', () async {
      await setUpTestApp();
      final storage = getIt<LocalStorageService>();
      final failing = _Directory(storage, () async => throw AppException(message: 'No internet connection.'));
      await expectLater(failing.watchInstitutions(), emitsError(isA<AppException>()));

      await _Directory(storage, () async => [demoSchool]).watchInstitutions().drain<void>();
      expect(await failing.watchInstitutions().toList(), [
        [demoSchool],
      ]);
    });

    test('the chosen school follows the directory (renamed / new logo)', () async {
      await setUpTestApp(school: demoSchool);
      final storage = getIt<LocalStorageService>();
      const renamed = Institution(
        id: AuthDemoData.schoolId,
        name: 'Greenfield Intl.',
        city: 'Delhi',
        logoUrl: 'https://x/logo.png',
      );
      await _Directory(storage, () async => [renamed]).watchInstitutions().drain<void>();
      expect(getIt<IInstitutionRepository>().chosen, renamed);
    });
  });

  group('InstitutionBloc', () {
    test('loads, searches by name / city / board, selects and remembers the school', () async {
      await setUpTestApp();
      final bloc = getIt<InstitutionBloc>()..add(const InstitutionsRequested());
      final loaded = await bloc.stream.firstWhere((s) => s.status == LoadStatus.loaded);
      expect(loaded.institutions, LocalInstitutionRepository.demo);
      expect(loaded.selected, isNull);

      Future<List<String>> search(String q) async {
        bloc.add(InstitutionQueryChanged(q));
        final s = await bloc.stream.firstWhere((s) => s.query == q);
        return [for (final i in s.visible) i.id];
      }

      expect(await search('greenfield'), [AuthDemoData.schoolId]);
      expect(await search('  KOCHI '), ['sch_st_marys']);
      expect(await search('icse'), ['sch_st_marys']);
      expect(await search('cbse'), ['sch_delhi_public', AuthDemoData.schoolId]);
      expect(await search('nowhere'), isEmpty);
      expect(await search(''), hasLength(4));
      expect(bloc.state.suggestions, isEmpty, reason: 'no suggestions until something is typed');
      await search('school');
      expect(bloc.state.suggestions.length, lessThanOrEqualTo(InstitutionState.maxSuggestions));

      // picking a school selects it, clears the search and remembers it
      bloc.add(InstitutionSelected(demoSchool));
      final picked = await bloc.stream.firstWhere((s) => s.selected == demoSchool);
      expect(picked.query, isEmpty);
      await pumpEventQueue();
      expect(getIt<IInstitutionRepository>().chosen, demoSchool);

      // "Change" goes back to searching; the remembered school stays until another one is picked
      bloc.add(const InstitutionCleared());
      await bloc.stream.firstWhere((s) => s.selected == null);
      expect(getIt<IInstitutionRepository>().chosen, demoSchool);
      await bloc.close();

      // the next sign-in starts on the remembered school
      final again = getIt<InstitutionBloc>();
      expect(again.state.selected, demoSchool);
      await again.close();
    });

    test('error without a saved list, then retry', () async {
      await setUpTestApp();
      var fail = true;
      final repo = _Directory(getIt(), () async {
        if (fail) throw AppException(message: 'No internet connection. Check your network and try again.');
        return [demoSchool];
      });
      final bloc = InstitutionBloc(repo)..add(const InstitutionsRequested());
      final err = await bloc.stream.firstWhere((s) => s.status == LoadStatus.error);
      expect(err.error, 'No internet connection. Check your network and try again.');
      fail = false;
      bloc.add(const InstitutionsRequested());
      final ok = await bloc.stream.firstWhere((s) => s.status == LoadStatus.loaded);
      expect(ok.institutions, [demoSchool]);
      expect(ok.error, isNull);
      await bloc.close();
    });
  });

  group('AuthBloc sign-in', () {
    test('email + password to the right school signs in (no passcode step)', () async {
      await setUpTestApp();
      final bloc = getIt<AuthBloc>();
      expect(bloc.state.status, AuthStatus.unauthenticated);
      bloc.add(
        EmailSignInRequested(
          schoolId: AuthDemoData.schoolId,
          email: ' ${DemoData.demoEmail} ',
          password: DemoData.demoPassword,
        ),
      );
      expect((await _next(bloc, (s) => s.busy)).status, AuthStatus.authenticating);
      final s = await _next(bloc, (s) => !s.busy);
      expect(s.isAuthenticated, isTrue);
      expect(s.guardian, DemoData.guardian);
      expect(s.method, SignInMethod.email);
    });

    test('wrong password: readable error, still signed out', () async {
      await setUpTestApp();
      final bloc = getIt<AuthBloc>()
        ..add(const EmailSignInRequested(schoolId: AuthDemoData.schoolId, email: DemoData.demoEmail, password: 'nope'));
      final s = await _next(bloc, (s) => s.error != null);
      expect(s.status, AuthStatus.unauthenticated);
      expect(s.error, 'Incorrect email or password.');
    });

    test('an account of another school is signed out with a clear message', () async {
      await setUpTestApp();
      final bloc = getIt<AuthBloc>()
        ..add(
          EmailSignInRequested(schoolId: _otherSchool.id, email: DemoData.demoEmail, password: DemoData.demoPassword),
        );
      final s = await _next(bloc, (s) => s.error != null);
      expect(s.isAuthenticated, isFalse);
      expect(s.error, 'This account belongs to a different school. Choose the right school and try again.');
      expect(await getIt<IAuthRepository>().currentGuardian(), isNull);

      bloc.add(GoogleSignInRequested(_otherSchool.id));
      await _next(bloc, (s) => s.busy);
      expect((await _next(bloc, (s) => !s.busy)).error, contains('different school'));
    });

    test('Google signs in; a cancelled picker returns to the form without a message', () async {
      await setUpTestApp();
      final bloc = getIt<AuthBloc>()..add(const GoogleSignInRequested(AuthDemoData.schoolId));
      final s = await _next(bloc, (s) => s.isAuthenticated);
      expect(s.method, SignInMethod.google);

      final cancelled = AuthBloc(_CancelledGoogle(getIt()))..add(const GoogleSignInRequested(AuthDemoData.schoolId));
      await _next(cancelled, (s) => s.busy);
      final back = await _next(cancelled, (s) => !s.busy);
      expect(back.status, AuthStatus.unauthenticated);
      expect(back.error, isNull);
      await cancelled.close();
    });

    test('password reset: confirmation, or the reason it was not sent', () async {
      await setUpTestApp();
      final bloc = getIt<AuthBloc>()..add(const PasswordResetRequested(' ${DemoData.demoEmail} '));
      expect((await _next(bloc, (s) => s.resetSending)).resetSentTo, isNull);
      final sent = await _next(bloc, (s) => !s.resetSending);
      expect(sent.resetSentTo, DemoData.demoEmail);
      expect(sent.isAuthenticated, isFalse);
      expect((getIt<IAuthRepository>() as MockAuthRepository).resetEmails, [DemoData.demoEmail]);

      bloc.add(const PasswordResetRequested('rajesh@'));
      final failed = await _next(bloc, (s) => s.error != null);
      expect(failed.error, 'Enter a valid email address.');
      expect(failed.resetSentTo, isNull);

      bloc.add(const AuthMessageCleared());
      expect((await _next(bloc, (s) => s.error == null)).status, AuthStatus.unauthenticated);
    });

    test('session survives a restart; logout clears it', () async {
      await setUpTestApp(signedIn: true);
      expect(getIt<AuthBloc>().state.isAuthenticated, isTrue);
      getIt<AuthBloc>().add(const LogoutRequested());
      await _next(getIt<AuthBloc>(), (s) => s.status == AuthStatus.unauthenticated);
      expect(await getIt<IAuthRepository>().currentGuardian(), isNull);
    });

    test('a session restore that throws shows sign-in instead of hanging', () async {
      await setUpTestApp();
      final bloc = AuthBloc(_ThrowingRestore(getIt()))..add(const AuthStarted());
      expect((await bloc.stream.first).status, AuthStatus.unauthenticated);
      await bloc.close();
    });
  });

  test('redirect guard: sign-in is the only public page; select child needs a session', () async {
    await setUpTestApp();
    expect(RoutePaths.isPublic(RoutePaths.login), isTrue);
    expect(RoutePaths.isPublic('/school'), isFalse);
    expect(RoutePaths.isPublic(RoutePaths.selectChild), isFalse);
    expect(RoutePaths.signedOutHome, RoutePaths.login);
    expect(RoutePaths.isPublic(RoutePaths.signedInHome), isFalse);

    final out = getIt<AuthBloc>().state;
    expect(authRedirect(out, '/home'), RoutePaths.login);
    expect(authRedirect(out, RoutePaths.login), isNull);
    expect(authRedirect(out, RoutePaths.selectChild), RoutePaths.login);

    getIt<AuthBloc>().add(const GoogleSignInRequested(AuthDemoData.schoolId));
    final inn = await _next(getIt<AuthBloc>(), (s) => s.isAuthenticated);
    expect(authRedirect(inn, RoutePaths.login), RoutePaths.selectChild);
    expect(authRedirect(inn, RoutePaths.selectChild), isNull);
  });

  group('screens', () {
    testWidgets('search the school on sign-in -> sign in -> select child -> home', (t) async {
      await setUpTestApp();
      await pumpApp(t);
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text('Choose your school'), findsNothing);
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      // no suggestions until something is typed
      expect(find.byKey(const Key('school-suggestions')), findsNothing);

      // search by city, then by board, then a miss
      await _typeSchool(t, 'pune');
      expect(find.byKey(const ValueKey('school-sch_vidya_niketan')), findsOneWidget);
      expect(find.byKey(const ValueKey('school-${AuthDemoData.schoolId}')), findsNothing);
      await _typeSchool(t, 'zzz');
      expect(find.byKey(const Key('school-no-match')), findsOneWidget);
      await _typeSchool(t, 'cbse');
      expect(find.byKey(const ValueKey('school-sch_st_marys')), findsNothing);
      expect(find.text('New Delhi • CBSE'), findsOneWidget);

      // Sign in needs a school
      await t.enterText(
        find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)),
        DemoData.demoEmail,
      );
      await t.enterText(
        find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)),
        DemoData.demoPassword,
      );
      await t.ensureVisible(find.byKey(const Key('login-submit')));
      await t.tap(find.byKey(const Key('login-submit')));
      await t.pumpAndSettle();
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);

      await _typeSchool(t, 'green');
      await t.tap(find.byKey(const ValueKey('school-${AuthDemoData.schoolId}')));
      await t.pumpAndSettle();
      expect(getIt<IInstitutionRepository>().chosen, demoSchool);
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(
        find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(AuthDemoData.school)),
        findsOneWidget,
      );
      expect(find.text('Use the email your school registered for you'), findsOneWidget);
      expect(find.text('Continue with Google'), findsOneWidget);
      // the old onboarding is gone
      for (final gone in ['Mobile / WhatsApp', 'Apple ID', 'Register', 'Verify Mobile Number']) {
        expect(find.textContaining(gone), findsNothing, reason: gone);
      }

      await t.ensureVisible(find.byKey(const Key('login-submit')));
      await t.tap(find.byKey(const Key('login-submit')));
      await t.pumpAndSettle();

      expect(_location(t), RoutePaths.selectChild);
      expect(find.text('Who are you checking on today?'), findsOneWidget);
      await t.tap(find.byKey(ValueKey('select-child-${DemoData.ananya.id}')));
      await t.pumpAndSettle();
      expect(_location(t), startsWith(RoutePaths.home));
      expect(getIt<FamilyBloc>().state.selected?.id, DemoData.ananya.id);
    });

    testWidgets('a remembered school is filled in; Change opens the search to pick another', (t) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(t);
      expect(find.byType(LoginScreen), findsOneWidget);
      expect(find.text(AuthDemoData.school), findsOneWidget);

      await t.tap(find.byKey(const Key('login-change-school')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-school')), findsNothing);
      await _typeSchool(t, 'delhi public');
      await t.tap(find.byKey(ValueKey('school-${_otherSchool.id}')));
      await t.pumpAndSettle();
      expect(find.text(_otherSchool.name), findsOneWidget);
      expect(getIt<IInstitutionRepository>().chosen, _otherSchool);
    });

    testWidgets('signing in to the wrong school shows the reason and stays signed out', (t) async {
      await setUpTestApp(school: _otherSchool);
      await pumpApp(t, location: RoutePaths.login);
      await t.enterText(
        find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)),
        DemoData.demoEmail,
      );
      await t.enterText(
        find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)),
        DemoData.demoPassword,
      );
      await t.tap(find.byKey(const Key('login-submit')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsOneWidget);
      expect(
        find.text('This account belongs to a different school. Choose the right school and try again.'),
        findsOneWidget,
      );
      expect(_location(t), RoutePaths.login);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);

      // changing school clears the message
      await t.tap(find.byKey(const Key('login-change-school')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsNothing);
      await _typeSchool(t, 'greenfield');
      await t.tap(find.byKey(const ValueKey('school-${AuthDemoData.schoolId}')));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsNothing);
    });

    testWidgets('Continue with Google signs in to the chosen school', (t) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(t, location: RoutePaths.login);
      await t.ensureVisible(find.byKey(const Key('login-google')));
      await t.tap(find.byKey(const Key('login-google')));
      await t.pumpAndSettle();
      expect(getIt<AuthBloc>().state.method, SignInMethod.google);
      expect(find.text('Who are you checking on today?'), findsOneWidget);
    });

    testWidgets('Continue with Google without a school asks for the school', (t) async {
      await setUpTestApp();
      await pumpApp(t, location: RoutePaths.login);
      await t.ensureVisible(find.byKey(const Key('login-google')));
      await t.tap(find.byKey(const Key('login-google')));
      await t.pumpAndSettle();
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
    });

    testWidgets('school list: loading, error with retry, empty', (t) async {
      await setUpTestApp();
      var gate = Completer<List<Institution>>();
      final repo = _Directory(getIt(), () => gate.future);
      await _replaceDirectory(repo);
      await pumpApp(t, location: RoutePaths.login);
      await t.enterText(find.byKey(const Key('school-search')), 'gre');
      await t.pump();
      expect(find.byKey(const Key('school-loading')), findsOneWidget);

      gate.completeError(AppException(message: 'No internet connection. Check your network and try again.'));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('school-error')), findsOneWidget);
      expect(find.text('No internet connection. Check your network and try again.'), findsOneWidget);

      gate = Completer()..complete(const []);
      await t.tap(find.text('Retry'));
      await t.pumpAndSettle();
      expect(repo.calls, 2);
      expect(find.byKey(const Key('school-empty')), findsOneWidget);
    });

    testWidgets('the saved list is searchable at once while the fresh one loads', (t) async {
      await setUpTestApp();
      await getIt<LocalStorageService>().setString(
        AppConstants.institutionsCacheKey,
        jsonEncode([demoSchool.toJson()]),
      );
      final gate = Completer<List<Institution>>();
      await _replaceDirectory(_Directory(getIt(), () => gate.future));
      await pumpApp(t, location: RoutePaths.login);
      await t.enterText(find.byKey(const Key('school-search')), 'school');
      await t.pump();
      expect(find.byKey(const ValueKey('school-${AuthDemoData.schoolId}')), findsOneWidget);
      expect(find.byKey(ValueKey('school-${_otherSchool.id}')), findsNothing);

      gate.complete(LocalInstitutionRepository.demo);
      await t.pumpAndSettle();
      expect(find.byKey(ValueKey('school-${_otherSchool.id}')), findsOneWidget);
    });
  });
}

class _ThrowingRestore extends MockAuthRepository {
  _ThrowingRestore(super.storage);
  @override
  Future<Guardian?> currentGuardian() async => throw StateError('restore failed');
}
