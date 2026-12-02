# Edvio Staff: office staff and bus helper app

Flutter app for the school's non-teaching staff. One app, two experiences chosen by the login's `users/{uid}.role`:

- **Office staff** (`role: "staff"`): principal, vice principal, accountant, office administrator, office staff and
  general staff. Check-in, attendance corrections, leave, notices.
- **Bus helpers** (`role: "attendant"`): the helper who rides with the driver. Bus, trips, student marking, own check-in
  and leave on the transport records.

Teachers use the Edvio Teacher app and drivers the Edvio Driver app. Those logins (and parent / admin logins) are signed
out again with a message ("Teachers use the Edvio Teacher app", "Drivers use the Edvio Driver app", "This app is for
school staff"). Shared data layout: [`website/docs/DATA_CONTRACT.md`](../../website/docs/DATA_CONTRACT.md) sections 1,
12 and 14, and [`website/docs/STAFF_PORTAL_CONTRACT.md`](../../website/docs/STAFF_PORTAL_CONTRACT.md) (same records as
the web staff portal, written with `source: "app"`).

## What staff can do

- **Both**: sign in with the school email and password, forgot password (reset email); **Home** with the greeting,
  date, today's check-in card, leave status and the latest notices; **Notices** with a detail page; in-app
  **Notifications** (bell, unread dot, mark read, opens the notification's screen); **Profile** with name,
  designation, employee id, phone and email, and sign out; push notifications (FCM).
- **Office staff** (tabs Home, Attendance, Leave, Profile): check in / check out (Late after the school's
  `checkInBy`, default 08:15); month view with Present / Late / Leave counts and admin corrections; correction
  (regularization) requests: create, edit or withdraw while Pending, with the office's decision note; leave balance per
  policy type (used = approved days), Apply (validated like the web portal: reason of 10+ characters, Sundays not
  counted, quota, overlap), withdraw while Pending, history with the decision note.
- **Bus helpers** (tabs Home, Bus, Students, Profile): bus card and the driver with **Call**; today's pickup and drop
  trips; pre-trip checklist (required before a pickup starts), start / end trip; the trip's student list with
  **Boarded / Absent / Dropped (Arrived) / Undo**, guardian **Call**, search, stop and status filters; roster and route
  stops; own check-in / check-out and leave on the transport records. Live location is shared by the driver app only.

## Run

Verified toolchain: Flutter 3.44.1 / Dart 3.12.1. Run from this folder.

```sh
flutter pub get
flutter run -d chrome                      # demo data (default)
flutter run --dart-define=BACKEND=firebase # the school's Firestore (admin web project)
flutter run --dart-define=BACKEND=firebase --dart-define=EMULATOR=true   # local emulators (see website/tools/e2e)
flutter test                               # 63 tests
flutter analyze
flutter build apk --debug --dart-define=BACKEND=firebase
```

Demo logins (default build, no real data): tap a demo card on the sign-in screen, or use
`meera.office@greenfield.edu` (Office Staff) / `sunita.devi@greenfield.edu` (Bus Helper, Bus 14) with password
`shift123`. The demo also holds teacher, driver, parent and admin logins (same password) that the app refuses:
`anita.sharma@greenfield.edu`, `rajesh.kumar@greenfield.edu`, `rahul.sharma@gmail.com`, `admin@greenfield.edu`.

Firebase builds sign in with the email the office registered (admin web > Staff & HR > app login) and the password set
from the invite email. `users/{uid}` must have `role: "staff"` with `staffId` (and `staffRole`), or
`role: "attendant"` with `crewId` (and `staffId`).

`lib/firebase_options.dart` holds the Edvio Staff registrations in project `school-admin-tatos-2610` (Android
`tatos.tech.staff_app` 1:845227645501:android:c4cc2a8d362974f3c0a854, iOS `tatos.tech.staffApp`). The app initializes from
`firebase_options.dart` only; no `google-services.json` is used.

## Structure

```
lib/
├── design_system/    tokens, components, layouts, feedback, animations (copied from the parent app; Inter)
├── config/           app_config.dart (BACKEND local | firebase, EMULATOR), routes/ (routes.dart, routes_config.dart)
├── constants/        app_constants.dart
├── core/             bloc/data_bloc.dart (stream BLoC base), widgets/data_view.dart (loading / error / empty / data)
├── di/               injection.dart (GetIt), mock_repositories.dart + demo_data.dart (local), firebase_repositories.dart
├── modules/<feature>/{bloc,models,repositories,screens}
│     auth, shell (dock + tab header), home, profile, notices, notifications,
│     staff_attendance, staff_leave                                 (office staff)
│     crew, bus, trips, bus_attendance, students, crew_attendance, crew_leave, shared   (bus helpers, from the driver app)
├── utils/            exceptions/, helpers/ (clock, dates), services/ (cache, link launcher, local storage,
│                     firebase/staff_session.dart, firebase/push_notification_service.dart)
└── main.dart
```

Flow: Screen → BLoC → `I<Feature>Repository` → `Mock…Repository` (in-memory `DemoStore`, cache-first streams) or
`Firebase…Repository` (`StaffSession` wraps `users/{uid}` and, for helpers, `tr_crew/{crewId}`; Firestore offline
persistence makes every snapshot listener cache-first). The office records are built by pure functions in the models
(`checkInDoc`, `regularizationDoc`, `leaveDoc`, `leaveMirrorDoc`, `withdrawnLeaveDoc`), shared by both backends.

Routes: shell branches `/home`, `/attendance`, `/leave`, `/bus`, `/students`, `/profile` (office tabs: home, attendance,
leave, profile; helper tabs: home, bus, students, profile; a helper's `/attendance` and `/leave` open full screen);
pushed `/leave/apply`, `/notices`, `/notices/:id`, `/notifications`, `/students/stops`, `/bus/trips/:id`,
`/bus/trips/:id/checklist`; public `/login`, `/login/forgot`. Office staff are redirected from `/bus*` and `/students*`
to `/home`. A push's `data.route` must be one of `/home`, `/attendance`, `/leave`, `/notices`, `/notices/:id`,
`/notifications`, `/bus`, `/bus/trips/:id`; anything else opens `/notifications`.

## Firestore (BACKEND=firebase)

All under `schools/{sid}` unless noted. Every write carries `updatedAt` (ISO) and `updatedBy` (auth uid); office records
also carry `teacherId: staffId` like the teacher app and the web portal.

| Feature | Reads | Writes |
|---|---|---|
| Sign-in | `users/{uid}`; helpers `tr_crew/{crewId}` | none |
| Push | | `users/{uid}/fcm_tokens/{token}` = `{token, app: "staff", platform, updatedAt}`; deleted on sign-out |
| Profile | office `staff/{staffId}` (never `staff_hr`); helper `tr_crew/{crewId}`; `school/school` | none |
| Notices | `com_notices` where `status == "Published"`, filtered on the device by audience / `targetStaffIds` | none |
| Notifications | `stf_notifications` where `uid == auth uid` order by `at` desc limit 50 | update `{read: true, updatedAt, updatedBy}` |
| Office check-in | `staff_attendance/{date}_{staffId}`, `staff_attendance` where `staffId ==`, `set_leave_policy/policy` | set `{id, staffId, date, in, out: null, status: Present/Late, note: "", source: "app"}`; check-out updates `out` only |
| Corrections | `staff_regularizations` where `staffId ==` | set `{id, staffId, date, type, time, reason, note, status: "Pending", at}`; edit (same doc, keeps `at`) and delete while Pending |
| Office leave | `staff_leaves` where `staffId ==`, `lm_withdrawn` where `teacherId ==`, `set_leave_policy/policy`, `staff/{staffId}` | `staff_leaves/{lr_…}` `{id, staffId, from, to, start, end, type, days, coverage, reason, handovers, note?, status: "Pending", createdAt}`; `approvals/lv_{id}` (web `mirrorRow()`); withdraw: `lm_withdrawn/{id}` (copy, `status: "Cancelled"`, `withdrawnAt`) then delete `staff_leaves/{id}` |
| Helper bus | `tr_crew/{crewId}`, `tr_buses/{busId}`, `tr_crew` where `busId ==` (driver), `students` where `busId ==` | none |
| Trips | `tr_trips` where `busId ==` and `date ==`; history order by `date` | creates today's two `scheduled` trips; checklist, start, end (contract 14.3) |
| Student marks | `tr_attendance/{tripId}` | transaction: `marks.{studentId} = {status, at, by, byName, stopId}`, counts, trip counts |
| Helper check-in | `tr_crew_attendance/{date}_{crewId}`, where `crewId ==`, `tr_settings/policy` | set `{crewId, name, role, busId, date, in, out, status, source: "app", note}`; update `out` |
| Helper leave | `tr_crew_leaves` where `crewId ==` | set `{id, crewId, name, role, busId, type, from, to, days, reason, status: "Pending", appliedAt}`; delete while Pending |

## Tests

- `test/auth_routing_test.dart`: Firebase sign-in per role (staff, attendant, teacher, driver, parent, admin refused and
  signed out), router guard, push route fallback, demo sign-in landing on the role's tabs, sign out.
- `test/check_in_test.dart`: Late logic, the exact `staff_attendance` doc, policy deadline, check-out patch,
  regularization create / edit / withdraw, helper `tr_crew_attendance`, Home check-in.
- `test/leave_test.dart`: leave days and validation, exact `staff_leaves` and `approvals` docs, withdraw to
  `lm_withdrawn`, balance, helper `tr_crew_leaves`, apply + withdraw from the screens.
- `test/helper_marking_test.dart`: checklist, start, Boarded / Undo / Absent, guardian and driver Call, end trip;
  exact `tr_attendance` marks on Firestore.
- `test/notifications_test.dart`: own rows newest first, the exact read patch, the bloc's unread count, tap to read and open.
- `test/screens_sweep_test.dart`: every screen of both roles renders without errors.

Firestore repositories are tested against `fake_cloud_firestore` + `firebase_auth_mocks`; screens on the demo backend.
