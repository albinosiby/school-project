import 'package:driver_app/constants/app_constants.dart';
import 'package:driver_app/di/demo_data.dart';
import 'package:driver_app/di/injection.dart';
import 'package:driver_app/modules/attendance/models/attendance_models.dart';
import 'package:driver_app/modules/auth/bloc/auth_bloc.dart';
import 'package:driver_app/modules/institutions/repositories/institution_repository_interface.dart';
import 'package:driver_app/modules/trips/models/trip_models.dart';
import 'package:driver_app/utils/services/local_storage_service.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'helpers/pump_app.dart';

void main() {
  group('auth', () {
    testWidgets('signed-out user lands on sign-in: school search with suggestions, pick, then wrong password is refused and the demo driver signs in', (tester) async {
      await setUpTestApp();
      await pumpApp(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text('EDVIO DRIVER'), findsOneWidget);
      expect(find.text('Driver Terminal Access'), findsNothing);
      expect(find.text('Sunita Devi'), findsNothing); // no helper demo login
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      expect(find.byKey(const Key('school-suggestions')), findsNothing); // nothing until something is typed

      // search by city, then a miss, then by board
      await typeSchool(tester, 'pune');
      expect(find.byKey(const ValueKey('school-sch_vidya_niketan')), findsOneWidget);
      expect(find.byKey(const ValueKey('school-${DemoStore.schoolId}')), findsNothing);
      await typeSchool(tester, 'zzz');
      expect(find.byKey(const Key('school-no-match')), findsOneWidget);
      await typeSchool(tester, 'cbse');
      expect(find.byKey(const ValueKey('school-sch_st_marys')), findsNothing);
      expect(find.text('Gurugram • CBSE'), findsOneWidget);

      // pick the demo school: the chosen card replaces the search box and the choice is remembered
      await tester.tap(find.byKey(const ValueKey('school-${DemoStore.schoolId}')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(DemoStore.schoolName)), findsOneWidget);
      expect(find.byKey(const Key('login-change-school')), findsOneWidget);
      expect(getIt<IInstitutionRepository>().chosen, demoSchool);

      await submitLogin(tester, DemoStore.driverEmail, 'wrongpass');
      expect(find.text('Incorrect email or password.'), findsOneWidget);
      expect(find.text('DEMO LOGIN'), findsNothing); // no demo sign-in shortcut on the sign-in page
      await submitLogin(tester, DemoStore.driverEmail, DemoStore.password);
      expect(find.textContaining(RegExp(r'^Good (morning|afternoon|evening), Rajesh$')), findsOneWidget);
      expect(find.text('Bus 14'), findsWidgets);
    });

    testWidgets('Sign in without a picked school flags the school field and stays signed out', (tester) async {
      await setUpTestApp();
      await pumpApp(tester);
      await submitLogin(tester, DemoStore.driverEmail, DemoStore.password);
      expect(find.text('Search and pick your school first'), findsOneWidget);
      expect(find.byKey(const Key('login-error')), findsNothing);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
      expect(find.text('Welcome back'), findsOneWidget);
      // typing clears the flag
      await typeSchool(tester, 'green');
      expect(find.text('Search and pick your school first'), findsNothing);
    });

    testWidgets('a login of another school is refused with the school name and stays signed out; changing school clears it', (tester) async {
      await setUpTestApp(school: otherSchool);
      await pumpApp(tester);
      expect(find.text(otherSchool.name), findsOneWidget);
      await submitLogin(tester, DemoStore.driverEmail, DemoStore.password);
      expect(find.byKey(const Key('login-error')), findsOneWidget);
      expect(find.text(AppConstants.notAtSchool(otherSchool.name)), findsOneWidget);
      expect(AppConstants.notAtSchool('Delhi Public School'), 'This account is not registered at Delhi Public School. Pick the right school and try again.');
      expect(find.text('Welcome back'), findsOneWidget);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
      expect(getIt<LocalStorageService>().getString(AppConstants.sessionKey), isNull);

      await tester.tap(find.byKey(const Key('login-change-school')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('login-error')), findsNothing);
      expect(find.byKey(const Key('login-school')), findsNothing);
      await pickSchool(tester, demoSchool);
      await submitLogin(tester, DemoStore.driverEmail, DemoStore.password);
      expect(find.textContaining(', Rajesh'), findsOneWidget);
    });

    testWidgets('a remembered school is filled in next time; Change opens the search to pick another', (tester) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(tester);
      expect(find.byKey(const Key('school-search')), findsNothing);
      expect(find.descendant(of: find.byKey(const Key('login-school')), matching: find.text(DemoStore.schoolName)), findsOneWidget);

      await tester.tap(find.byKey(const Key('login-change-school')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('login-school')), findsNothing);
      expect(find.byKey(const Key('school-search')), findsOneWidget);
      await pickSchool(tester, otherSchool);
      expect(find.text(otherSchool.name), findsOneWidget);
      expect(getIt<IInstitutionRepository>().chosen, otherSchool);
    });

    testWidgets('a bus helper (attendant) login is refused with the Edvio Staff message and stays signed out', (tester) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(tester);
      await submitLogin(tester, DemoStore.helperEmail, DemoStore.password);
      expect(find.text(AppConstants.helperUsesStaffApp), findsOneWidget);
      expect(AppConstants.helperUsesStaffApp, 'Bus helpers now use the Edvio Staff app. Install it and sign in with the same email.');
      expect(find.text('Welcome back'), findsOneWidget); // still on sign-in
      expect(getIt<AuthBloc>().state.status, AuthStatus.unauthenticated);
      expect(getIt<LocalStorageService>().getString(AppConstants.sessionKey), isNull);
    });

    testWidgets('a saved bus helper session is signed out on start with the same message', (tester) async {
      await setUpTestApp(signedInAs: 'crw_002');
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
      await pumpApp(tester);
      expect(find.text('Welcome back'), findsOneWidget);
      expect(find.text(AppConstants.helperUsesStaffApp), findsOneWidget);
      expect(getIt<LocalStorageService>().getString(AppConstants.sessionKey), isNull);
    });

    testWidgets('a restored session opens Home and sign out returns to sign-in', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester);
      expect(find.textContaining(', Rajesh'), findsOneWidget);
      await tester.tap(find.text('Profile').last);
      await settle(tester);
      expect(find.text('Driver · Bus 14'), findsOneWidget);
      await tapVisible(tester, find.text('Sign out'));
      await settle(tester);
      await tester.tap(find.text('Sign out').last);
      await settle(tester);
      expect(find.text('Welcome back'), findsOneWidget);
    });
  });

  group('driver trip journey', () {
    testWidgets('checklist blocks the start, then start, mark pupils, end trip', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester);
      final store = getIt<DemoStore>();
      final tripId = Trip.idFor(store.today, 'bus_01', TripKind.pickup);
      expect(store.trips[tripId]!.isScheduled, isTrue);

      await tester.tap(find.text('Start pre-trip checklist'));
      await settle(tester);
      expect(find.text('Morning Pickup'), findsOneWidget);
      await tester.tap(find.textContaining('Complete pre-trip checklist'));
      await settle(tester);
      expect(find.text('Pre-trip checklist'), findsOneWidget);
      for (var i = 0; i < Checklist.items.length; i++) {
        await tester.tap(find.byType(CheckboxListTile).at(i));
        await tester.pump();
      }
      expect(find.textContaining('All 6 checks passed'), findsOneWidget);
      await tester.tap(find.text('Save & mark passed'));
      await settle(tester);
      expect(store.trips[tripId]!.checklist.complete, isTrue);

      // back on the trip: start it
      await tester.tap(find.text('Start pickup trip'));
      await settle(tester);
      await tester.tap(find.text('Start trip'));
      await settle(tester);
      expect(store.trips[tripId]!.isActive, isTrue);
      expect(find.text('Live'), findsWidgets);

      // mark the first pupil boarded, the second absent
      await tapVisible(tester, find.byKey(const ValueKey('mark-Boarded-Aarav Sharma')));
      await settle(tester);
      await tapVisible(tester, find.byKey(const ValueKey('mark-Absent-Ananya Patel')));
      await settle(tester);
      final att = store.attendance[tripId]!;
      expect(att.of('stu_101')!.status, MarkStatus.boarded);
      expect(att.of('stu_102')!.status, MarkStatus.absent);
      expect(att.of('stu_101')!.by, 'crw_001');
      expect(store.trips[tripId]!.boarded, 1);
      expect(store.trips[tripId]!.absent, 1);

      // end the trip: boarded pupils arrive at school
      await tapVisible(tester, find.text('End trip'));
      await settle(tester);
      await tester.tap(find.text('End trip').last);
      await settle(tester);
      final done = store.trips[tripId]!;
      expect(done.isCompleted, isTrue);
      expect(store.attendance[tripId]!.of('stu_101')!.status, MarkStatus.dropped);
      expect(done.dropped, 1);
      expect(done.absent, 1);
    });

    testWidgets('the helper marks; the driver can still mark a pupil on the live trip and undo', (tester) async {
      final store = DemoStore();
      final tripId = Trip.idFor(store.today, 'bus_01', TripKind.pickup);
      store.trips[tripId] = store.trips[tripId]!.copyWith(status: TripStatus.active, startedAt: DateTime.now(), checklist: const Checklist(brakes: true, lights: true, tyres: true, fuel: true, firstAid: true, cleanliness: true));
      await setUpTestApp(signedInAs: 'crw_001', store: store);
      await pumpApp(tester);
      await tapVisible(tester, find.text('Open live trip'));
      await settle(tester);
      expect(find.text('Helper marks students; you can mark if needed'), findsOneWidget);
      await tapVisible(tester, find.byKey(const ValueKey('mark-Boarded-Aarav Sharma')));
      await settle(tester);
      expect(store.attendance[tripId]!.of('stu_101')!.byName, 'Rajesh Kumar');
      await tapVisible(tester, find.byKey(const ValueKey('mark-Undo-Aarav Sharma')));
      await settle(tester);
      expect(store.attendance[tripId]!.of('stu_101'), isNull);
    });
  });

  group('students', () {
    testWidgets('roster shows guardian phone and Call opens the dialer; stop filter narrows the list', (tester) async {
      final launcher = await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/students');
      expect(find.text('14 students on Bus 14'), findsOneWidget);
      expect(find.textContaining('+91 98100 00001'), findsOneWidget);
      await tester.tap(find.bySemanticsLabel('Call Mr. Rahul Sharma'));
      await settle(tester);
      expect(launcher.opened, ['tel:+919810000001']);
      await tester.enterText(find.byType(TextField).first, 'DLF');
      await settle(tester);
      expect(find.text('Rohan Verma'), findsOneWidget);
      expect(find.text('Aarav Sharma'), findsNothing);
    });

    testWidgets('tapping a pupil opens the card with the medical note and recent attendance', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/students');
      await tester.tap(find.text('Aarav Sharma'));
      await settle(tester);
      expect(find.text('Peanut allergy (EpiPen in front pouch)'), findsOneWidget);
      expect(find.text('RECENT BUS ATTENDANCE'), findsOneWidget);
      expect(find.text('Dropped'), findsWidgets);
    });

    testWidgets('a driver without a bus sees the empty state', (tester) async {
      final store = DemoStore();
      store.crew['crw_001'] = store.crew['crw_001']!.copyWith(busId: '', bus: '');
      await setUpTestApp(signedInAs: 'crw_001', store: store);
      await pumpApp(tester, location: '/students');
      expect(find.text('No bus allotted yet'), findsOneWidget);
    });
  });

  group('crew attendance and leave', () {
    testWidgets('check in and out from Home, then the day shows on My attendance', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester);
      expect(find.text('Not checked in'), findsOneWidget);
      await tapVisible(tester, find.text('Check in'));
      await settle(tester);
      expect(find.textContaining('On duty since'), findsOneWidget);
      await tester.pump(const Duration(seconds: 5)); // the "Checked in" snack bar covers the card
      await settle(tester);
      await tapVisible(tester, find.text('Check out'));
      await settle(tester);
      expect(find.text('Shift complete'), findsOneWidget);
      final store = getIt<DemoStore>();
      final day = store.crewDays['${store.today}_crw_001']!;
      expect(day.punchedIn && day.punchedOut, isTrue);
      await tapVisible(tester, find.text('Attendance'));
      await settle(tester);
      expect(find.text('Shift complete'), findsOneWidget);
      expect(find.text('Present'), findsWidgets);
    });

    testWidgets('apply for leave and withdraw it', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/profile/leave');
      expect(find.text('Approved'), findsOneWidget);
      await tester.tap(find.text('Apply for leave'));
      await settle(tester);
      await tester.tap(find.text('Sick'));
      await tester.tap(find.text('Submit request'));
      await settle(tester);
      expect(find.text('Give a short reason for the leave.'), findsOneWidget);
      await tester.enterText(find.byType(TextFormField), 'Fever and cold');
      await tester.tap(find.text('Submit request'));
      await settle(tester);
      expect(find.text('Pending'), findsOneWidget);
      final store = getIt<DemoStore>();
      expect(store.leaves.values.where((l) => l.crewId == 'crw_001' && l.isPending).single.type, 'Sick');
      await tester.tap(find.text('Withdraw'));
      await settle(tester);
      await tester.tap(find.text('Withdraw').last);
      await settle(tester);
      expect(find.text('Pending'), findsNothing);
    });
  });

  group('notices and profile', () {
    testWidgets('notices show only crew-visible ones and open the detail', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/notices');
      expect(find.textContaining('Fog timings'), findsOneWidget);
      expect(find.text('Exam marks window'), findsNothing);
      await tester.tap(find.textContaining('Fog timings'));
      await settle(tester);
      expect(find.textContaining('every route starts 20 minutes later'), findsOneWidget);
    });

    testWidgets('edit profile saves phone and emergency contact', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/profile/edit');
      await tester.enterText(find.byType(TextFormField).at(0), '+91 90000 00000');
      await tester.enterText(find.byType(TextFormField).at(2), 'Asha Kumar');
      await tester.tap(find.text('Save changes'));
      await settle(tester);
      final me = getIt<DemoStore>().crew['crw_001']!;
      expect(me.phone, '+91 90000 00000');
      expect(me.emergencyName, 'Asha Kumar');
    });

    testWidgets('trip history lists completed trips with the kind filter', (tester) async {
      await setUpTestApp(signedInAs: 'crw_001');
      await pumpApp(tester, location: '/trips/history');
      expect(find.text('Morning Pickup'), findsWidgets);
      await tester.tap(find.text('Drop'));
      await settle(tester);
      expect(find.text('Morning Pickup'), findsNothing);
      expect(find.text('Afternoon Drop'), findsWidgets);
    });
  });
}
