import 'dart:convert';
import 'package:driver_app/config/routes/routes_config.dart';
import 'package:driver_app/constants/app_constants.dart';
import 'package:driver_app/di/demo_data.dart';
import 'package:driver_app/di/injection.dart';
import 'package:driver_app/main.dart';
import 'package:driver_app/modules/auth/bloc/auth_bloc.dart';
import 'package:driver_app/modules/institutions/models/institution.dart';
import 'package:driver_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:driver_app/utils/services/link_launcher.dart';
import 'package:driver_app/utils/services/mock_latency.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

class FakeLauncher implements LinkLauncher {
  FakeLauncher({this.succeeds = true});
  final bool succeeds;
  final List<String> opened = [];

  @override
  Future<bool> open(String url) async {
    opened.add(url);
    return succeeds;
  }
}

/// The demo crew's school in the local school directory, and one they do not belong to.
final demoSchool = LocalInstitutionRepository.demo.firstWhere((i) => i.id == DemoStore.schoolId);
final otherSchool = LocalInstitutionRepository.demo.firstWhere((i) => i.id == 'sch_delhi_public');

/// Fresh DI container with the mock repositories and no simulated latency.
/// [signedInAs] restores a saved session (crew id) as after a restart; [school] was picked on sign-in before.
Future<FakeLauncher> setUpTestApp({String? signedInAs, bool launcherSucceeds = true, DemoStore? store, Institution? school}) async {
  GoogleFonts.config.allowRuntimeFetching = false;
  MockLatency.delay = Duration.zero;
  SharedPreferences.setMockInitialValues({
    'driver_session_crew': ?signedInAs,
    if (school != null) AppConstants.chosenInstitutionKey: jsonEncode(school.toJson()),
  });
  final launcher = FakeLauncher(succeeds: launcherSucceeds);
  await configureDependencies(linkLauncher: launcher, store: store);
  getIt<AuthBloc>().add(const AuthStarted());
  await getIt<AuthBloc>().stream.firstWhere((s) => s.status != AuthStatus.unknown);
  return launcher;
}

/// Test fonts are wider than the design font, so overflow reports are not meaningful here.
void ignoreOverflow() {
  final old = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    old?.call(d);
  };
  addTearDown(() => FlutterError.onError = old);
}

/// Pumps the whole app (router + guard) at the phone design size.
Future<void> pumpApp(WidgetTester tester, {String? location}) async {
  ignoreOverflow();
  tester.view.physicalSize = const Size(402, 874);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  final router = createRouter(getIt<AuthBloc>(), initialLocation: location ?? '/home');
  await tester.pumpWidget(DriverApp(router: router));
  await tester.pumpAndSettle();
}

Future<void> settle(WidgetTester tester) async {
  await tester.pump();
  await tester.pumpAndSettle(const Duration(milliseconds: 100));
}

/// Types [query] into the school search box of sign-in.
Future<void> typeSchool(WidgetTester tester, String query) async {
  await tester.enterText(find.byKey(const Key('school-search')), query);
  await tester.pumpAndSettle();
}

/// Searches for [school] on sign-in and taps its suggestion (the chosen-school card replaces the search box).
Future<void> pickSchool(WidgetTester tester, Institution school) async {
  await typeSchool(tester, school.name.substring(0, 5));
  await tester.tap(find.byKey(ValueKey('school-${school.id}')));
  await tester.pumpAndSettle();
}

/// Fills in email + password on sign-in and taps Sign in (the school must be picked already).
Future<void> submitLogin(WidgetTester tester, String email, String password) async {
  await tester.enterText(find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)), email);
  await tester.enterText(find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)), password);
  await tester.ensureVisible(find.byKey(const Key('login-submit')));
  await tester.tap(find.byKey(const Key('login-submit')));
  await settle(tester);
}

/// Scrolls the vertical list until [finder] is built and visible (lists are longer than the phone), then taps it.
Future<void> tapVisible(WidgetTester tester, Finder finder) async {
  final list = find.byWidgetPredicate((w) => w is ListView && w.scrollDirection == Axis.vertical).last;
  for (var i = 0; i < 25 && finder.evaluate().isEmpty; i++) {
    await tester.drag(list, const Offset(0, -250), warnIfMissed: false);
    await tester.pumpAndSettle();
  }
  for (var i = 0; i < 50 && finder.evaluate().isEmpty; i++) {
    await tester.drag(list, const Offset(0, 250), warnIfMissed: false);
    await tester.pumpAndSettle();
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
  await tester.tap(finder);
}
