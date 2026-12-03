import 'dart:async';
import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:teacher_app/constants/app_constants.dart';
import 'package:teacher_app/modules/auth/bloc/auth_bloc.dart';
import 'package:teacher_app/modules/auth/models/auth_models.dart';
import 'package:teacher_app/modules/auth/repositories/auth_repository_interface.dart';
import 'package:teacher_app/modules/auth/screens/login_screen.dart';
import 'package:teacher_app/modules/institutions/bloc/institution_bloc.dart';
import 'package:teacher_app/modules/institutions/repositories/firebase_institution_repository.dart';
import 'package:teacher_app/modules/institutions/repositories/institution_repository_interface.dart';
import 'package:teacher_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:teacher_app/utils/exceptions/app_exception.dart';
import 'package:teacher_app/utils/services/local_storage_service.dart';

final _school = LocalInstitutionRepository.demoSchool;
final _other = LocalInstitutionRepository.demo.firstWhere((i) => i.id == 'sch_delhi_public');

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

/// Sign-in that never happens (these tests stop at the school field).
class _NoAuth implements IAuthRepository {
  @override
  AuthUser? get currentUser => null;
  @override
  Future<AuthUser?> restoreSession() async => null;
  @override
  Future<AuthUser> signIn({required String schoolId, required String email, required String password}) => throw UnimplementedError();
  @override
  Future<AuthUser> signInWithGoogle({required String schoolId}) => throw UnimplementedError();
  @override
  Future<void> sendPasswordReset(String email) async {}
  @override
  Future<void> signOut() async {}
}

Future<LocalStorageService> _storage([Map<String, Object> values = const {}]) async {
  SharedPreferences.setMockInitialValues(values);
  final storage = LocalStorageService();
  await storage.init();
  return storage;
}

Future<InstitutionBloc> _pumpLogin(WidgetTester tester, IInstitutionRepository directory) async {
  tester.view.physicalSize = const Size(390, 844);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final auth = AuthBloc(_NoAuth());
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
  await tester.pump();
  return schools;
}

void main() {
  group('Institution', () {
    test('parses the callable\'s entries and skips the ones without id or name', () {
      final list = Institution.listFromJson([
        {'id': 'a', 'name': ' A School ', 'city': 'Pune', 'board': 'CBSE', 'logoUrl': 'https://x/l.png'},
        {'id': '', 'name': 'No id'},
        {'name': 'No id either'},
        'junk',
      ]);
      expect(list.length, 1);
      expect(list.first.name, 'A School');
      expect(list.first.subtitle, 'Pune • CBSE');
      expect(Institution.fromJson(list.first.toJson()), list.first);
      expect(Institution.listFromJson(null), isEmpty);
    });
    test('matches on name, short name, city and board, case-insensitively', () {
      expect(_school.matches('GREEN'), isTrue);
      expect(_school.matches('gis'), isTrue);
      expect(_school.matches('delhi'), isTrue);
      expect(_school.matches('cbse'), isTrue);
      expect(_school.matches('kochi'), isFalse);
      expect(_school.matches('  '), isTrue);
    });
    test('the callable response is unwrapped', () async {
      final repo = FirebaseInstitutionRepository(await _storage(), call: () async => {
        'institutions': [_school.toJson(), _other.toJson()],
      });
      expect(await repo.fetch(), [_school, _other]);
    });
  });

  group('school directory (stale-while-revalidate)', () {
    test('first start: fetched, saved on the device; next start shows the saved list first', () async {
      final storage = await _storage();
      final repo = _Directory(storage, () async => LocalInstitutionRepository.demo);
      expect(await repo.watchInstitutions().toList(), [LocalInstitutionRepository.demo]);
      expect(storage.getString(AppConstants.institutionsCacheKey), isNotNull);

      // the next start: the saved list first, then the (changed) fresh one
      final fresh = [_school];
      final again = _Directory(storage, () async => fresh);
      expect(await again.watchInstitutions().toList(), [LocalInstitutionRepository.demo, fresh]);
      // unchanged: emitted once
      final same = _Directory(storage, () async => fresh);
      expect(await same.watchInstitutions().toList(), [fresh]);
    });

    test('a failed refresh keeps the saved list; it only errors when nothing is saved', () async {
      final storage = await _storage();
      final failing = _Directory(storage, () async => throw AppException(message: 'offline'));
      await expectLater(failing.watchInstitutions().toList(), throwsA(isA<AppException>()));

      await storage.setString(AppConstants.institutionsCacheKey, jsonEncode([_school.toJson()]));
      expect(await failing.watchInstitutions().toList(), [[_school]]);
    });

    test('the chosen school is remembered, found by id and follows the directory', () async {
      final storage = await _storage();
      final repo = _Directory(storage, () async => [_school.copyWithName('Greenfield International (renamed)')]);
      expect(repo.chosen, isNull);
      expect(repo.byId(_school.id), isNull);
      await repo.choose(_school);
      expect(repo.chosen, _school);
      expect(repo.byId(_school.id), _school);
      expect(repo.byId(_other.id), isNull);

      await repo.watchInstitutions().toList();
      expect(repo.chosen?.name, 'Greenfield International (renamed)');
      expect(repo.byId(_school.id)?.name, 'Greenfield International (renamed)');
    });
  });

  group('InstitutionBloc', () {
    test('loads, suggests on a query, selects (remembered) and clears', () async {
      final storage = await _storage();
      final repo = LocalInstitutionRepository(storage);
      final b = InstitutionBloc(repo);
      expect(b.state.selected, isNull);
      b.add(const InstitutionsRequested());
      await b.stream.firstWhere((s) => s.status == InstitutionStatus.loaded);
      expect(b.state.institutions, LocalInstitutionRepository.demo);
      expect(b.state.suggestions, isEmpty);

      b.add(const InstitutionQueryChanged('cbse'));
      await b.stream.first;
      expect(b.state.suggestions.map((i) => i.id), ['sch_delhi_public', _school.id]);

      b.add(InstitutionSelected(_school));
      await b.stream.first;
      expect(b.state.selected, _school);
      expect(b.state.query, '');
      await Future<void>.delayed(Duration.zero);
      expect(repo.chosen, _school);

      b.add(const InstitutionCleared());
      await b.stream.first;
      expect(b.state.selected, isNull);
      expect(repo.chosen, _school, reason: 'the remembered school stays until another one is picked');
      await b.close();

      // the next login page starts with the remembered school
      expect(InstitutionBloc(LocalInstitutionRepository(storage)).state.selected, _school);
    });

    test('a failed load with nothing saved is an error state with the message', () async {
      final b = InstitutionBloc(_Directory(await _storage(), () async => throw AppException(message: 'offline')));
      b.add(const InstitutionsRequested());
      final s = await b.stream.firstWhere((s) => s.status == InstitutionStatus.error);
      expect(s.error, 'offline');
      await b.close();
    });
  });

  group('login page school list', () {
    testWidgets('loading, error with retry, empty', (t) async {
      var gate = Completer<List<Institution>>();
      final repo = _Directory(await _storage(), () => gate.future);
      await _pumpLogin(t, repo);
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
      final storage = await _storage({AppConstants.institutionsCacheKey: jsonEncode([_school.toJson()])});
      final gate = Completer<List<Institution>>();
      await _pumpLogin(t, _Directory(storage, () => gate.future));
      await t.enterText(find.byKey(const Key('school-search')), 'school');
      await t.pump();
      expect(find.byKey(ValueKey('school-${_school.id}')), findsOneWidget);
      expect(find.byKey(ValueKey('school-${_other.id}')), findsNothing);

      gate.complete(LocalInstitutionRepository.demo);
      await t.pumpAndSettle();
      expect(find.byKey(ValueKey('school-${_other.id}')), findsOneWidget);
    });
  });
}

extension on Institution {
  Institution copyWithName(String name) =>
      Institution(id: id, name: name, short: short, city: city, board: board, affiliation: affiliation, logoUrl: logoUrl);
}
