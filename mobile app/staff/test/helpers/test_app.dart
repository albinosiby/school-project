import 'dart:convert';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:staff_app/config/routes/routes_config.dart';
import 'package:staff_app/constants/app_constants.dart';
import 'package:staff_app/di/demo_data.dart';
import 'package:staff_app/di/injection.dart';
import 'package:staff_app/main.dart';
import 'package:staff_app/modules/auth/bloc/auth_bloc.dart';
import 'package:staff_app/modules/institutions/repositories/local_institution_repository.dart';
import 'package:staff_app/utils/services/firebase/staff_session.dart';
import 'package:staff_app/utils/services/link_launcher.dart';
import 'package:staff_app/utils/services/mock_latency.dart';

/// Wednesday 2 December 2026, 08:16 local: one minute after the default office check-in deadline.
final kNow = DateTime(2026, 12, 2, 8, 16, 30);

void pinClock([DateTime? at]) {
  final t = at ?? kNow;
  Clock.now = () => t;
}

class FakeLauncher implements LinkLauncher {
  final List<String> opened = [];
  @override
  Future<bool> open(String url) async {
    opened.add(url);
    return true;
  }
}

/// The demo school of the local backend, as the sign-in screen lists it.
const demoSchool = LocalInstitutionRepository.demoSchool;

/// Fresh DI container on the demo backend with no simulated latency and the clock pinned to [kNow].
/// [signedInUid] restores a saved session (as after a restart); [school] was picked on a previous sign-in.
Future<({DemoStore store, FakeLauncher launcher})> setUpDemoApp({String? signedInUid, DateTime? now, Institution? school}) async {
  GoogleFonts.config.allowRuntimeFetching = false;
  MockLatency.delay = Duration.zero;
  pinClock(now);
  SharedPreferences.setMockInitialValues({
    AppConstants.sessionKey: ?signedInUid,
    if (school != null) AppConstants.chosenInstitutionKey: jsonEncode(school.toJson()),
  });
  final launcher = FakeLauncher();
  final store = DemoStore();
  await configureDependencies(linkLauncher: launcher, store: store);
  getIt<AuthBloc>().add(const AuthStarted());
  await getIt<AuthBloc>().stream.firstWhere((s) => s.status != AuthStatus.unknown);
  return (store: store, launcher: launcher);
}

/// Test fonts are wider than Inter, so overflow reports are not meaningful here.
void ignoreOverflow() {
  final old = FlutterError.onError;
  FlutterError.onError = (d) {
    if (d.exceptionAsString().contains('overflowed')) return;
    old?.call(d);
  };
  addTearDown(() => FlutterError.onError = old);
}

/// Pumps the whole app (router + guard) at the phone design size.
Future<void> pumpApp(WidgetTester tester, {String location = '/home'}) async {
  ignoreOverflow();
  tester.view.physicalSize = const Size(402, 874);
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.reset);
  await tester.pumpWidget(StaffApp(router: createRouter(getIt<AuthBloc>(), initialLocation: location)));
  await tester.pumpAndSettle();
}

/// Types [query] into the school search box of sign-in and picks the suggestion with [schoolId].
Future<void> pickSchool(WidgetTester tester, {String query = 'greenfield', String schoolId = DemoStore.schoolId}) async {
  await tester.enterText(find.byKey(const Key('school-search')), query);
  await tester.pumpAndSettle();
  await tester.tap(find.byKey(ValueKey('school-$schoolId')));
  await tester.pumpAndSettle();
}

/// Fills the sign-in form (the demo school first, unless one is already picked) and taps Sign in.
Future<void> signInDemo(WidgetTester tester, String email, {String password = DemoStore.password}) async {
  if (find.byKey(const Key('login-school')).evaluate().isEmpty) await pickSchool(tester);
  await tester.enterText(find.descendant(of: find.byKey(const Key('login-email')), matching: find.byType(TextFormField)), email);
  await tester.enterText(find.descendant(of: find.byKey(const Key('login-password')), matching: find.byType(TextFormField)), password);
  await tester.tap(find.byKey(const Key('sign_in')));
  await tester.pumpAndSettle();
}

/// A Firestore session on fakes: `users/{uid}` seeded with [userDoc], signed in, loaded.
Future<StaffSession> fakeSession(FakeFirebaseFirestore db, {required String uid, required Map<String, dynamic> userDoc}) async {
  await db.collection('users').doc(uid).set(userDoc);
  final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid, email: '${userDoc['email'] ?? ''}'));
  final s = StaffSession(db: db, auth: auth);
  await s.load();
  return s;
}

CollectionReference<Map<String, dynamic>> schoolCol(FakeFirebaseFirestore db, String name, [String sid = 'sch_1']) => db.collection('schools').doc(sid).collection(name);

const officeUserDoc = {'schoolId': 'sch_1', 'role': 'staff', 'staffId': 'stf_041', 'staffRole': 'office_staff', 'name': 'Meera Nair', 'email': 'meera.office@greenfield.edu'};
const helperUserDoc = {'schoolId': 'sch_1', 'role': 'attendant', 'staffId': 'stf_088', 'crewId': 'crw_002', 'name': 'Sunita Devi', 'email': 'sunita.devi@greenfield.edu'};
