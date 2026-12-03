# Edvio Driver: school bus driver app

Flutter app for the school's **bus drivers**. It is driver-only: bus helpers (role `attendant`) use the separate
**Edvio Staff** app. A helper who signs in here is refused with "Bus helpers now use the Edvio Staff app. Install it and
sign in with the same email." and signed out. The helper still appears in this app as the driver's partner on the bus
(name and Call). The transport office manages everything from the admin web (Transport section). Shared data layout: [`website/docs/DATA_CONTRACT.md`](../../website/docs/DATA_CONTRACT.md) section 14.

## What the driver can do

- **Sign in**: school email + password (one screen with the Edvio logo, "Welcome back" and Forgot password; the old
  welcome page redirects here).
- **Home**: greeting and date, bus card (number, registration, route, students, stops, free seats), live location
  sharing during a trip, the next or live trip with its primary action, shift check-in / check-out, the bus helper with
  a Call button, quick actions (Students, Route stops, Apply leave, Trip history).
- **Trips**: today's morning pickup and afternoon drop with their state; the route's stops; trip history with counts.
- **Trip detail**: pre-trip checklist (six items, required before a pickup starts), start trip (optional odometer), the
  student list with guardian name and phone with **Call**, search, stop and status filters, end trip with note. The helper
  marks pupils in the Edvio Staff app; the driver can still mark **Boarded / Absent / Arrived (Dropped) / Undo** when
  needed (e.g. the helper is absent). Ending a pickup marks every boarded pupil as arrived at school. A live trip of
  today shares the phone's location with parents (contract 14.10).
- **Students**: the bus roster with class, roll, stop, guardian phone and Call; student card with medical note and recent
  bus attendance; route stops with the pupils at each stop.
- **Profile**: identity, bus, licence (drivers), editable phone / address / emergency contact, my attendance (month view),
  leave requests (apply, withdraw while pending), transport notices, sign out.

## Run

Verified toolchain: Flutter 3.44.1 / Dart 3.12.1. Run from this folder.

```sh
flutter pub get
flutter run                                # the school's Firestore (default for run / build; `--dart-define=BACKEND=firebase` is optional)
flutter run --dart-define=BACKEND=local    # demo data, no sign-in needed
flutter run --dart-define=EMULATOR=true    # local emulators (see website/tools/e2e)
flutter test                               # 146 tests
flutter analyze
```

Demo login (default build, no real data): tap the demo card on the sign-in screen, or use
`rajesh.kumar@greenfield.edu` with password `shift123`. The demo helper `sunita.devi@greenfield.edu` is refused (she
uses Edvio Staff) and shows as Rajesh's partner on Bus 14.

Firebase builds sign in with the email the transport office registered (admin web > Transport > Drivers) and the
password set from the invite email. `users/{uid}` must have `role: driver` and `crewId`; `role: attendant` is refused
with the Edvio Staff message and signed out (also for a session saved by an older build).

## Structure

```
lib/
├── design_system/    tokens, components, layouts, feedback, animations (synced with the parent app: Inter font,
│                     bundled in assets/fonts so nothing is fetched on the road; app logo in assets/images)
├── config/           app_config.dart (local | firebase, EMULATOR), routes/ (routes.dart, routes_config.dart)
├── constants/        app_constants.dart
├── core/             bloc/data_bloc.dart (stream BLoC base), widgets/data_view.dart (loading / error / empty / data)
├── di/               injection.dart (GetIt), mock_repositories.dart + demo_data.dart (local), firebase_repositories.dart
├── modules/<feature>/{bloc,models,repositories,screens}
│     auth, crew (me + bus + helper), home, trips, students, attendance (marks), crew_attendance, leave, notices, profile,
│     live_location; shared/widgets/crew_widgets.dart holds DriverTabHeader / DriverTabPage (the parent's tab header)
├── utils/            exceptions/, helpers/ (dates), services/ (cache, link launcher, local storage, firebase/crew_session.dart)
└── main.dart
```

Flow: Screen → BLoC → `I<Feature>Repository` → `Mock…Repository` (in-memory `DemoStore`) or `Firebase…Repository`
(`CrewSession` wraps `users/{uid}` + `tr_crew/{crewId}`; Firestore offline persistence makes reads cache-first).

Routes: tabs `/home`, `/trips`, `/students`, `/profile`; pushed `/trips/:id`, `/trips/:id/checklist`, `/trips/history`,
`/students/stops`, `/profile/attendance`, `/profile/leave`, `/profile/leave/apply`, `/profile/edit`, `/notices`, `/notices/:id`;
public `/login`, `/login/forgot` (`/welcome` redirects to `/login`). Signed-out users are redirected to `/login`.

## Firestore (BACKEND=firebase)

Collections under `schools/{sid}` (contract section 14): `tr_crew`, `tr_buses`, `tr_trips/{date}_{busId}_{kind}`,
`tr_attendance/{same id}` (`marks.{studentId} = {status, at, by, byName, stopId}`), `tr_crew_attendance/{date}_{crewId}`,
`tr_crew_leaves`, `tr_settings/policy`, plus `students` where `busId == my bus` and published `com_notices`. Marks are
written in a transaction so the driver and the helper (in Edvio Staff) can mark at the same time. The rules allow a crew member only
their own bus's records (`website/firestore.rules`, tested in `website/tools/rules_test`).

`lib/firebase_options.dart` holds the "Driver App (Android)" values (`tatos.tech.school.driver_app`, registered 4 Nov 2026).

## Tests

`test/journeys_test.dart` drives the whole app on the mock backend: sign-in, helper (attendant) login and saved helper
session refused with the Edvio Staff message, checklist gate, start trip, mark pupils, end trip, driver backup marking
and undo, roster search and Call (`tel:`), student card, check-in / out, leave apply / withdraw, notices, edit profile,
trip history. `test/layout_sweep_test.dart` lays out every route (portrait, landscape, landscape with keyboard) at
text scale 1.15 with Inter loaded. `test/firebase_repositories_test.dart` runs the Firestore repositories against
`fake_cloud_firestore`.

### Route stop details
Stop configuration is name-based. Planned pickup/drop timing fields are not displayed in route or student screens.
Actual trip start/end and boarding/drop attendance timestamps are retained.
