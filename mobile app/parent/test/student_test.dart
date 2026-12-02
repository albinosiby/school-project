import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/design_system/design_system.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/modules/more/screens/more_screen.dart';
import 'package:parent_app/modules/ptm/bloc/ptm_action_bloc.dart';
import 'package:parent_app/modules/ptm/bloc/ptm_bloc.dart';
import 'package:parent_app/modules/ptm/models/ptm_models.dart';
import 'package:parent_app/modules/ptm/repositories/mock_ptm_repository.dart';
import 'package:parent_app/modules/ptm/repositories/ptm_repository_interface.dart';
import 'package:parent_app/modules/student/bloc/certificate_action_bloc.dart';
import 'package:parent_app/modules/student/bloc/student_profile_bloc.dart';
import 'package:parent_app/modules/student/models/certificate_models.dart';
import 'package:parent_app/modules/student/models/student_models.dart';
import 'package:parent_app/modules/student/repositories/mock_student_repository.dart';
import 'package:parent_app/modules/teachers/bloc/teachers_bloc.dart';
import 'package:parent_app/modules/teachers/models/teacher_models.dart';
import 'package:parent_app/modules/teachers/repositories/mock_teachers_repository.dart';
import 'package:parent_app/modules/teachers/repositories/teachers_demo_data.dart';
import 'package:parent_app/utils/services/cache_service.dart';
import 'package:parent_app/utils/services/mock_latency.dart';
import 'helpers/pump_app.dart';

const _aarav = 'stu_aarav';

// ---- helpers ------------------------------------------------------------------------------------

String _loc(WidgetTester t) {
  final cfg = GoRouter.of(t.element(find.byType(Scaffold).first)).routerDelegate.currentConfiguration;
  final last = cfg.last;
  return (last is ImperativeRouteMatch ? last.matches.uri : cfg.uri).toString();
}

Future<void> _pop(WidgetTester t) async {
  GoRouter.of(t.element(find.byType(Scaffold).last)).pop();
  await t.pumpAndSettle();
}

/// The page's vertical scrollable (sheets are found first when open, so use [inSheet]).
Finder _vScroll({bool inSheet = false}) {
  final all = find.byWidgetPredicate((w) => w is Scrollable && w.axisDirection == AxisDirection.down);
  return inSheet ? all.last : all.first;
}

Future<void> _show(WidgetTester t, Finder f, {bool inSheet = false}) async {
  await t.scrollUntilVisible(f, 250, scrollable: _vScroll(inSheet: inSheet));
  await t.pumpAndSettle();
}

/// Snackbars cover the bottom action bars; dismiss the current one before the next tap.
void _clearSnack(WidgetTester t) {
  for (final m in t.stateList<ScaffoldMessengerState>(find.byType(ScaffoldMessenger))) {
    m.removeCurrentSnackBar();
  }
}

/// Jumps the page's vertical list back to the top (lazy lists drop items scrolled far away).
Future<void> _top(WidgetTester t) async {
  t.state<ScrollableState>(_vScroll()).position.jumpTo(0);
  await t.pumpAndSettle();
}

Future<void> _tap(WidgetTester t, Finder f, {bool scroll = true}) async {
  _clearSnack(t);
  await t.pump();
  if (scroll) await t.ensureVisible(f);
  await t.pumpAndSettle();
  await t.tap(f);
  await t.pumpAndSettle();
}

Future<List<String>> _chipLabels(WidgetTester t) async {
  await _top(t);
  final w = t.widget<AppSolidChips>(find.byType(AppSolidChips).first);
  return [for (final i in w.items) w.labelOf?.call(i) ?? i];
}

/// Selects the filter chip showing [label] (chips scroll horizontally, so call the control directly).
Future<void> _chip(WidgetTester t, String label) async {
  await _top(t);
  final w = t.widget<AppSolidChips>(find.byType(AppSolidChips).first);
  final item = w.items.firstWhere((i) => (w.labelOf?.call(i) ?? i) == label);
  w.onChanged(item);
  await t.pumpAndSettle();
}

/// Opens a tab of the student profile (Overview / Attendance / Academics / Details).
Future<void> _profileTab(WidgetTester t, String label) async {
  await _top(t);
  await _tap(t, find.descendant(of: find.byKey(const Key('profile-tabs')), matching: find.text(label)));
}

void _mockClipboard(WidgetTester t) {
  t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, (call) async => null);
  addTearDown(() => t.binding.defaultBinaryMessenger.setMockMethodCallHandler(SystemChannels.platform, null));
}

Future<void> _enter(WidgetTester t, Key key, String text) async {
  final f = find.descendant(of: find.byKey(key), matching: find.byType(TextFormField));
  await t.ensureVisible(f);
  await t.enterText(f, text);
  await t.pumpAndSettle();
}

/// PTM repository with one virtual meeting that is live right now (to exercise Join).
class _LivePtmRepo implements IPtmRepository {
  final joins = <String>[];
  @override
  Stream<PtmData> watchMeetings(String childId) => Stream.value(
    PtmData(
      meetings: [
        Meeting(
          id: 'live',
          childId: childId,
          title: 'Live review',
          agenda: 'Happening now',
          teacherId: 'tch_anita',
          teacherName: 'Mrs. Anita Sharma',
          teacherRole: 'Mathematics',
          requestedAt: DateTime.now().subtract(const Duration(days: 1)),
          status: MeetingStatus.scheduled,
          start: DateTime.now().subtract(const Duration(minutes: 2)),
          mins: 30,
          mode: MeetingMode.virtual,
          link: 'https://meet.google.com/abc-defg-hij',
        ),
      ],
      teachers: TeachersDemoData.forChild(childId).faculty,
    ),
  );
  @override
  Future<void> recordJoin({required String childId, required String meetingId}) async => joins.add(meetingId);
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

class _EmptyPtmRepo implements IPtmRepository {
  @override
  Stream<PtmData> watchMeetings(String childId) =>
      Stream.value(PtmData(meetings: const [], teachers: TeachersDemoData.forChild(childId).faculty));
  @override
  dynamic noSuchMethod(Invocation i) => super.noSuchMethod(i);
}

void main() {
  setUp(() => MockLatency.delay = Duration.zero);

  // ---- models & repositories ----------------------------------------------------------------------
  group('PTM model and repository', () {
    final start = DateTime(2026, 11, 2, 10, 30);
    final m = Meeting(
      id: 'm',
      childId: _aarav,
      title: 't',
      agenda: 'a',
      teacherId: 'tch_anita',
      teacherName: 'x',
      requestedAt: DateTime(2026, 10, 30),
      status: MeetingStatus.scheduled,
      start: start,
      mins: 30,
      mode: MeetingMode.virtual,
      link: 'https://meet.google.com/abc-defg-hij',
    );

    test('join window: 10 minutes before until the end, scheduled virtual only', () {
      expect(m.canJoinAt(start.subtract(const Duration(minutes: 11))), isFalse);
      expect(m.canJoinAt(start.subtract(const Duration(minutes: 10))), isTrue);
      expect(m.canJoinAt(start.add(const Duration(minutes: 29))), isTrue);
      expect(m.canJoinAt(start.add(const Duration(minutes: 30))), isFalse);
      expect(m.copyWith(status: MeetingStatus.cancelled).canJoinAt(start), isFalse);
    });

    test('sections: Requested -> requests, Scheduled -> upcoming until start + mins, the rest -> past', () {
      final before = start.subtract(const Duration(hours: 1));
      expect(m.sectionAt(before), MeetingSection.upcoming);
      expect(m.sectionAt(start.add(const Duration(minutes: 29))), MeetingSection.upcoming);
      expect(m.sectionAt(start.add(const Duration(minutes: 30))), MeetingSection.past);
      expect(m.copyWith(status: MeetingStatus.requested).sectionAt(before), MeetingSection.requests);
      for (final s in [MeetingStatus.completed, MeetingStatus.declined, MeetingStatus.cancelled]) {
        expect(m.copyWith(status: s).sectionAt(before), MeetingSection.past, reason: s.wire);
      }
      expect(m.canCancelAt(before), isTrue);
      expect(m.canCancelAt(start.add(const Duration(hours: 1))), isFalse);
      expect(m.copyWith(status: MeetingStatus.requested).canCancelAt(start.add(const Duration(days: 9))), isTrue);
      expect(m.copyWith(status: MeetingStatus.declined).canCancelAt(before), isFalse);
      expect(MeetingStatus.fromWire('Completed'), MeetingStatus.completed);
      expect(MeetingMode.fromWire('Virtual'), MeetingMode.virtual);
      expect(MeetingMode.inPerson.wire, 'In-Person');
    });

    test('PtmData groups and sorts the sections', () {
      Meeting x(String id, MeetingStatus st, {DateTime? at, DateTime? req}) => Meeting(
        id: id,
        childId: _aarav,
        teacherId: 't',
        teacherName: 'T',
        requestedAt: req ?? DateTime(2026, 10, 1),
        status: st,
        start: at,
        mins: at == null ? null : 20,
      );
      final now = DateTime(2026, 11, 10, 12);
      final d = PtmData(
        teachers: const [],
        meetings: [
          x('r_old', MeetingStatus.requested, req: DateTime(2026, 11, 1)),
          x('r_new', MeetingStatus.requested, req: DateTime(2026, 11, 9)),
          x('u_late', MeetingStatus.scheduled, at: DateTime(2026, 11, 20)),
          x('u_soon', MeetingStatus.scheduled, at: DateTime(2026, 11, 11)),
          x('ended', MeetingStatus.scheduled, at: DateTime(2026, 11, 9)),
          x('done', MeetingStatus.completed, at: DateTime(2026, 10, 5)),
          x('declined', MeetingStatus.declined, req: DateTime(2026, 11, 2)),
        ],
      );
      expect(d.requests(now).map((m) => m.id), ['r_new', 'r_old']);
      expect(d.upcoming(now).map((m) => m.id), ['u_soon', 'u_late']);
      expect(d.past(now).map((m) => m.id), ['ended', 'declined', 'done']);
    });

    test('mock: cache-first, request adds a Requested meeting, cancel, join', () async {
      final cache = CacheService();
      final repo = MockPtmRepository(cache);
      final now = DateTime.now();
      final first = await repo.watchMeetings(_aarav).first;
      expect(first.requests(now), hasLength(1));
      expect(first.upcoming(now), hasLength(2));
      expect(first.past(now), hasLength(4));
      expect(first.past(now).map((m) => m.status).toSet(), {
        MeetingStatus.completed,
        MeetingStatus.declined,
        MeetingStatus.cancelled,
        MeetingStatus.scheduled,
      });
      expect(first.teachers, hasLength(6));
      expect(cache.contains('ptm:$_aarav'), isTrue);

      final seen = <PtmData>[];
      final sub = repo.watchMeetings(_aarav).listen(seen.add);
      await pumpEventQueue();
      final m = await repo.request(
        childId: _aarav,
        teacherId: 'tch_imran',
        mode: MeetingMode.virtual,
        agenda: ' Project marks ',
        preferred: ' Friday ',
      );
      await pumpEventQueue();
      expect(m.status, MeetingStatus.requested);
      expect(m.agenda, 'Project marks');
      expect(m.preferred, 'Friday');
      expect(m.teacherName, 'Mr. Imran Khan');
      expect(seen.last.requests(DateTime.now()).map((x) => x.id), contains(m.id));
      await expectLater(
        repo.request(childId: _aarav, teacherId: 'tch_nobody', mode: MeetingMode.inPerson, agenda: 'x'),
        throwsA(anything),
      );

      await repo.cancel(childId: _aarav, meetingId: m.id);
      await pumpEventQueue();
      final cancelled = seen.last.meetings.firstWhere((x) => x.id == m.id);
      expect(cancelled.status, MeetingStatus.cancelled);
      expect(cancelled.cancelledByParent, isTrue);
      await expectLater(repo.cancel(childId: _aarav, meetingId: m.id), throwsA(anything));

      final up = seen.last.upcoming(DateTime.now()).first;
      await repo.recordJoin(childId: _aarav, meetingId: up.id);
      await pumpEventQueue();
      expect(seen.last.meetings.firstWhere((x) => x.id == up.id).joinedAt, isNotNull);
      // cacheFirst completes a cancel only at its next event, so do not await it.
      unawaited(sub.cancel());
    });
  });

  group('Student repository', () {
    test('profile matches the attendance and marks data', () async {
      final repo = MockStudentRepository(CacheService());
      final p = await repo.watchProfile(_aarav).first;
      final att = DemoData.attendance(_aarav).overall;
      expect(p.present, att.present);
      expect(p.attendancePercent, att.percentage);
      expect(p.cgpa, isNotNull);
      expect(p.guardians.first.primary, isTrue);
      expect(p.academicYear, academicYearOf(DateTime.now()));
      expect(academicYearOf(DateTime(2026, 3, 1)), '2025-26');
      expect(academicYearOf(DateTime(2026, 4, 1)), '2026-27');
    });

    test('download records, request adds a pending certificate', () async {
      final repo = MockStudentRepository(CacheService());
      final seen = <List<Certificate>>[];
      final sub = repo.watchCertificates(_aarav).listen(seen.add);
      await pumpEventQueue();
      expect(seen.last, hasLength(6));
      await repo.recordDownload(childId: _aarav, certificateId: 'crt_a1');
      await pumpEventQueue();
      expect(seen.last.firstWhere((c) => c.id == 'crt_a1').downloadedAt, isNotNull);
      final c = await repo.requestCertificate(
        childId: _aarav,
        type: CertificateRequestType.character,
        purpose: 'Passport',
      );
      await pumpEventQueue();
      expect(seen.last, hasLength(7));
      expect(c.requested, isTrue);
      await expectLater(repo.recordDownload(childId: _aarav, certificateId: c.id), throwsA(anything));
      await expectLater(
        repo.requestCertificate(childId: _aarav, type: CertificateRequestType.character, purpose: 'Again'),
        throwsA(anything),
      );
      // cacheFirst completes a cancel only at its next event, so do not await it.
      unawaited(sub.cancel());
    });

    test('teachers follow the timetable and message threads', () async {
      final d = await MockTeachersRepository(CacheService()).watchTeachers(_aarav).first;
      expect(d.classTeacher.name, DemoData.aarav.classTeacher);
      expect(d.classTeacher.threadId, 'th_${_aarav}_ct');
      expect(d.byId('tch_imran')!.threadId, 'th_${_aarav}_st');
      expect(d.countOf(TeacherCategory.languages), 2);
      final n = TeachersDemoData.forChild('stu_ananya');
      expect(n.classTeacher.name, DemoData.ananya.classTeacher);
    });
  });

  group('BLoCs', () {
    setUp(() async => setUpTestApp(signedIn: true));

    test('PtmActionBloc validates the request form', () async {
      final bloc = getIt<PtmActionBloc>();
      bloc.add(const RequestPtm(childId: _aarav));
      final s = await bloc.stream.first;
      expect(s.status, PtmActionStatus.failure);
      expect(s.errors.keys, containsAll(['teacher', 'agenda']));
      await bloc.close();
    });

    test('PtmBloc, TeachersBloc, StudentProfileBloc load for a child', () async {
      final ptm = getIt<PtmBloc>()..add(const LoadChildData(_aarav));
      final teachers = getIt<TeachersBloc>()..add(const LoadChildData(_aarav));
      final profile = getIt<StudentProfileBloc>()..add(const LoadChildData(_aarav));
      expect((await ptm.stream.firstWhere((s) => s.hasData)).data!.meetings, isNotEmpty);
      expect((await teachers.stream.firstWhere((s) => s.hasData)).data!.faculty, hasLength(6));
      expect((await profile.stream.firstWhere((s) => s.hasData)).data!.child.id, _aarav);
      await Future.wait([ptm.close(), teachers.close(), profile.close()]);
    });

    test('CertificateActionBloc validates requests and downloads', () async {
      final bloc = getIt<CertificateActionBloc>();
      bloc.add(const RequestCertificate(childId: _aarav));
      final s = await bloc.stream.first;
      expect(s.errors.keys, containsAll(['type', 'purpose']));
      bloc.add(const DownloadCertificate(childId: _aarav, certificateId: 'crt_a2'));
      final done = await bloc.stream.firstWhere((s) => s.status == CertificateActionStatus.success);
      expect(done.certificate!.downloadedAt, isNotNull);
      await bloc.close();
    });
  });

  // ---- screens ------------------------------------------------------------------------------------
  testWidgets('More: every hub link opens its screen, sign out', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.more);
    expect(find.textContaining('Aarav Sharma'), findsWidgets);
    for (final l in [...moreStudentLinks, ...moreClassLinks, ...moreCommunicationLinks, ...moreAccountLinks]) {
      final f = find.byKey(Key('more-${l.route}'));
      await _show(t, f);
      await _tap(t, f);
      expect(_loc(t), l.route, reason: l.title);
      await _pop(t);
      expect(_loc(t), RoutePaths.more);
    }
    // profile card -> My Profile
    await _top(t);
    await _tap(t, find.byKey(const Key('more-profile-card')));
    expect(_loc(t), RoutePaths.profile);
    await _pop(t);
    // sign out (cancel first, then confirm)
    final out = find.byKey(const Key('more-sign-out'));
    await _show(t, out);
    await _tap(t, out);
    await _tap(t, find.text('Cancel'), scroll: false);
    expect(_loc(t), RoutePaths.more);
    await _tap(t, out);
    await _tap(t, find.text('Sign out').last, scroll: false);
    expect(RoutePaths.isPublic(_loc(t)), isTrue, reason: 'signed out');
  });

  testWidgets('Student profile: identity, switch child, links and actions', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.studentProfile);
    expect(find.text('Aarav Sharma'), findsOneWidget);
    expect(find.text('Class 10-B • Roll #14'), findsOneWidget);
    expect(find.text('Ashoka House • House Captain'), findsOneWidget);
    expect(find.byKey(const Key('profile-attendance')), findsOneWidget);

    // header actions
    await _tap(t, find.byTooltip('My profile'), scroll: false);
    expect(_loc(t), RoutePaths.profile);
    await _pop(t);

    // attendance card -> Academics attendance; CGPA -> marks
    await _tap(t, find.byKey(const Key('profile-attendance')));
    expect(_loc(t), RoutePaths.academicsSection('attendance'));
    GoRouter.of(t.element(find.byType(Scaffold).first)).go(RoutePaths.studentProfile);
    await t.pumpAndSettle();
    await _tap(t, find.text('Merit Points & Honors'));
    expect(_loc(t), RoutePaths.behaviour);
    await _pop(t);
    await _tap(t, find.widgetWithText(ActionChip, 'Timetable'));
    expect(_loc(t), RoutePaths.academicsSection('timetable'));
    GoRouter.of(t.element(find.byType(Scaffold).first)).go(RoutePaths.studentProfile);
    await t.pumpAndSettle();

    // honours sheet -> certificates
    await _show(t, find.text('View All'));
    await _tap(t, find.text('View All'));
    expect(find.text('Badges & Honors'), findsOneWidget);
    await _tap(t, find.text('View Certificates'));
    expect(_loc(t), RoutePaths.certificates);
    await _pop(t);

    // Details tab: teachers link, medical calls, guardians, documents
    await _profileTab(t, 'Details');
    await _show(t, find.text('View all teachers'));
    await _tap(t, find.text('View all teachers'));
    expect(_loc(t), RoutePaths.teachers);
    await _pop(t);
    await _show(t, find.byTooltip('Call Dr. Meera Kapoor'));
    await _tap(t, find.byTooltip('Call Dr. Meera Kapoor'));
    expect(find.textContaining('Calling Dr. Meera Kapoor'), findsOneWidget);
    await _tap(t, find.byTooltip('Call Sunita Sharma').first);
    expect(find.textContaining('Calling Sunita Sharma'), findsOneWidget);
    // Overview tab: transport
    await _profileTab(t, 'Overview');
    await _show(t, find.text('LIVE GPS'));
    await _tap(t, find.text('LIVE GPS'));
    expect(_loc(t), RoutePaths.trackLive);
    await _pop(t);
    await _show(t, find.byTooltip('Call Mahesh Singh'));
    await _tap(t, find.byTooltip('Call Mahesh Singh'));
    expect(find.textContaining('Calling Mahesh Singh'), findsOneWidget);
    await _profileTab(t, 'Details');
    await _show(t, find.text('Birth_Certificate.pdf'));
    await _tap(t, find.text('Birth_Certificate.pdf'));
    expect(find.textContaining('Opened Birth_Certificate.pdf'), findsOneWidget);
    await _tap(t, find.text('Certificates').last);
    expect(_loc(t), RoutePaths.certificates);
    await _pop(t);

    // dossier
    await _tap(t, find.text('Download Full Student Dossier (PDF)'), scroll: false);
    expect(find.textContaining('_Dossier_'), findsOneWidget);

    // switch child
    await t.scrollUntilVisible(find.text('Switch Profile'), -300, scrollable: _vScroll());
    await _tap(t, find.text('Switch Profile'));
    await _tap(t, find.text('Ananya Sharma').last, scroll: false);
    expect(find.text('Class 8-C • Roll #27'), findsOneWidget);
    expect(find.text('Tagore House • Cultural Prefect'), findsOneWidget);
  });

  testWidgets('Certificates: filter, search, sort, preview, download, share, request', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.certificates);
    expect(await _chipLabels(t), contains('All (6)'));
    expect(await _chipLabels(t), contains('Academic & Merit (3)'));
    expect(find.text('Academic Excellence Award'), findsWidgets);

    // category filter
    await _chip(t, 'Sports & Extra (1)');
    expect(find.text('Inter-House Athletics - 400 m Silver'), findsWidgets);
    expect(find.text('Academic Excellence Award'), findsNothing);
    await _chip(t, 'All (6)');

    // search + empty + clear
    await t.enterText(find.byType(TextField).first, 'olympiad');
    await t.pumpAndSettle();
    expect(find.text('Junior Mathematics Olympiad Certificate'), findsWidgets);
    expect(find.text('Academic Excellence Award'), findsNothing);
    await t.enterText(find.byType(TextField).first, 'zzz');
    await t.pumpAndSettle();
    expect(find.text('No certificates found'), findsOneWidget);
    await _tap(t, find.text('Clear filters'));
    expect(find.text('Academic Excellence Award'), findsWidgets);

    // sort
    await _tap(t, find.byTooltip('Sort certificates'), scroll: false);
    await _tap(t, find.text('Title (A-Z)'), scroll: false);
    expect(find.text('Academic Excellence Award'), findsWidgets);

    // preview -> share, preview -> download
    await _tap(t, find.text('Preview').first);
    expect(find.text('ISSUED BY'), findsOneWidget);
    await _tap(t, find.text('Share'));
    expect(find.textContaining('Share sheet opened'), findsOneWidget);
    await _tap(t, find.text('Preview').first);
    await _tap(t, find.widgetWithText(FilledButton, 'Download').last);
    expect(find.textContaining('saved to Downloads (simulated)'), findsOneWidget);
    expect(find.text('Downloaded'), findsOneWidget);

    // card download
    await _tap(t, find.widgetWithText(FilledButton, 'Download').at(1));
    expect(find.textContaining('saved to Downloads (simulated)'), findsOneWidget);
    expect(find.text('Downloaded'), findsWidgets);

    // request: validation then submit
    await _tap(t, find.text('Request a Certificate'), scroll: false);
    await _tap(t, find.text('Submit Request'));
    expect(find.text('Choose the certificate you need.'), findsOneWidget);
    expect(find.textContaining('Tell the office'), findsOneWidget);
    await _tap(t, find.byKey(const Key('cert-type')));
    await _tap(t, find.text('Transfer Certificate'), scroll: false);
    await _enter(t, const Key('cert-purpose'), 'Admission to a new school');
    await _tap(t, find.text('Submit Request'));
    expect(find.textContaining('Transfer Certificate requested'), findsOneWidget);
    expect(await _chipLabels(t), contains('All (7)'));
    await _show(t, find.text('Processing'));
    expect(find.text('Processing'), findsOneWidget);
  });

  testWidgets('PTM: sections, tabs, past details, join rule, copy, message, request', (t) async {
    _mockClipboard(t);
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.ptm);
    expect(await _chipLabels(t), ['All (7)', 'Requests (1)', 'Upcoming (2)', 'Past (4)']);
    expect(find.text('Waiting for Mrs. Kavita Rao to schedule'), findsOneWidget);
    expect(find.text('Preferred: Weekday after 3 pm'), findsOneWidget);

    // past: declined with reason, cancelled by the teacher, ended, completed with notes
    await _chip(t, 'Past (4)');
    expect(find.text('Waiting for Mrs. Kavita Rao to schedule'), findsNothing);
    expect(find.textContaining('Declined by Ms. Priya Menon: We covered'), findsOneWidget);
    expect(find.textContaining('Cancelled by Mr. Joseph Mathew: I am away'), findsOneWidget);
    expect(find.text('Ended'), findsOneWidget);
    await _show(t, find.text('MEETING NOTES'));
    expect(find.textContaining('Aarav scored well'), findsOneWidget);

    // upcoming: join is not open yet (tomorrow), copy link, teacher's note, in person room
    await _chip(t, 'Upcoming (2)');
    expect(find.text("TEACHER'S NOTE"), findsOneWidget);
    await _tap(t, find.text('Join Google Meet'));
    expect(find.textContaining('Join opens 10 minutes before'), findsOneWidget);
    await _tap(t, find.text('Copy Meeting Link'));
    expect(find.text('Meeting link copied'), findsOneWidget);
    await _show(t, find.text('In person • Computer Lab 2'));
    expect(find.text('In person • Computer Lab 2'), findsOneWidget);

    // message the teacher
    await _top(t);
    await _tap(t, find.text('Message').first);
    expect(_loc(t), startsWith('/messages/thread/th_${_aarav}_ct'));
    await _pop(t);

    // request: validation, then a real request
    await _chip(t, 'All (7)');
    await _tap(t, find.text('Request a Meeting'), scroll: false);
    expect(find.text('Choose a time slot.'), findsNothing);
    await _tap(t, find.text('Send Request'));
    expect(find.text('Choose a teacher.'), findsOneWidget);
    expect(find.text('Tell the teacher what you would like to discuss.'), findsOneWidget);
    await _tap(t, find.byKey(const Key('ptm-teacher')));
    await _tap(t, find.text('Mr. Imran Khan').last, scroll: false);
    await _tap(t, find.text('Online (Google Meet)'));
    await _enter(t, const Key('ptm-agenda'), 'Discuss the CS project');
    await _enter(t, const Key('ptm-preferred'), 'Friday morning');
    await _tap(t, find.text('Send Request'));
    expect(find.text('Request sent to Mr. Imran Khan'), findsOneWidget);
    expect(await _chipLabels(t), contains('Requests (2)'));
    expect(find.text('Waiting for Mr. Imran Khan to schedule'), findsOneWidget);
    expect(find.text('Prefers online'), findsNWidgets(2));
  });

  testWidgets('PTM: cancel a request and a scheduled meeting', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.ptm);
    await _tap(t, find.widgetWithText(TextButton, 'Cancel request'));
    expect(find.text('Cancel this request?'), findsOneWidget);
    await _tap(t, find.text('Cancel request').last, scroll: false);
    expect(find.text('Cancelled. The teacher has been told.'), findsOneWidget);
    expect(await _chipLabels(t), ['All (7)', 'Requests (0)', 'Upcoming (2)', 'Past (5)']);
    await _chip(t, 'Requests (0)');
    expect(find.text('No open requests'), findsOneWidget);
    expect(find.text('Send a request and the teacher will set a time.'), findsOneWidget);

    await _chip(t, 'Upcoming (2)');
    await _tap(t, find.widgetWithText(TextButton, 'Cancel meeting').first);
    expect(find.text('Cancel this meeting?'), findsOneWidget);
    await _tap(t, find.text('Cancel meeting').last, scroll: false);
    expect(await _chipLabels(t), ['All (7)', 'Requests (0)', 'Upcoming (1)', 'Past (6)']);
    await _chip(t, 'Past (6)');
    expect(find.text('Cancelled by you'), findsNWidgets(2));
  });

  testWidgets('PTM: empty state explains the request flow', (t) async {
    await setUpTestApp(signedIn: true);
    getIt.unregister<IPtmRepository>();
    getIt.registerSingleton<IPtmRepository>(_EmptyPtmRepo());
    await pumpApp(t, location: RoutePaths.ptm);
    expect(find.text('No meetings yet'), findsOneWidget);
    expect(find.text('Send a request and the teacher will set a time.'), findsOneWidget);
    expect(await _chipLabels(t), ['All (0)', 'Requests (0)', 'Upcoming (0)', 'Past (0)']);
  });

  testWidgets('PTM: join opens the Meet link when live (and copies on failure)', (t) async {
    _mockClipboard(t);
    final launcher = await setUpTestApp(signedIn: true);
    final repo = _LivePtmRepo();
    getIt.unregister<IPtmRepository>();
    getIt.registerSingleton<IPtmRepository>(repo);
    await pumpApp(t, location: RoutePaths.ptm);
    await _tap(t, find.text('Join Google Meet'));
    expect(launcher.opened, ['https://meet.google.com/abc-defg-hij']);
    expect(repo.joins, ['live']);
  });

  testWidgets('PTM: join falls back to copying the link when Meet cannot open', (t) async {
    _mockClipboard(t);
    final failing = await setUpTestApp(signedIn: true, launcherSucceeds: false);
    getIt.unregister<IPtmRepository>();
    getIt.registerSingleton<IPtmRepository>(_LivePtmRepo());
    await pumpApp(t, location: RoutePaths.ptm);
    await _tap(t, find.text('Join Google Meet'));
    expect(failing.opened, hasLength(1));
    expect(find.textContaining('Could not open Google Meet'), findsOneWidget);
  });

  testWidgets('Teachers: class teacher, filter, search, sort, call, message, request PTM', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: RoutePaths.teachers);
    expect(find.text('Mrs. Anita Sharma, M.Sc.'), findsOneWidget);
    expect(find.text('6 Active'), findsOneWidget);
    expect(await _chipLabels(t), contains('All (6)'));
    expect(find.text('Academic instructors for Class 10-B'), findsOneWidget);

    // filter chips
    await _chip(t, 'Languages (2)');
    expect(find.text('Ms. Priya Menon'), findsOneWidget);
    expect(find.text('Mr. Imran Khan'), findsNothing);
    await _chip(t, 'All (6)');

    // search + clear
    await t.enterText(find.byType(TextField).first, 'computer');
    await t.pumpAndSettle();
    expect(find.text('Mr. Imran Khan'), findsOneWidget);
    expect(find.text('Ms. Priya Menon'), findsNothing);
    await t.enterText(find.byType(TextField).first, 'zzz');
    await t.pumpAndSettle();
    expect(find.text('No teachers match'), findsOneWidget);
    await _tap(t, find.text('Clear filters'));
    expect(find.text('Ms. Priya Menon'), findsOneWidget);

    // sort sheet
    await _tap(t, find.byTooltip('Sort teachers'), scroll: false);
    await _tap(t, find.text('Subject'), scroll: false);

    // row message button -> chat thread
    await _tap(t, find.byTooltip('Message Mr. Imran Khan'));
    expect(_loc(t), startsWith('/messages/thread/th_${_aarav}_st'));
    await _pop(t);

    // detail sheet: call, message, request PTM
    await _tap(t, find.text('Mr. Imran Khan'));
    expect(find.text('OFFICE HOURS'), findsOneWidget);
    await _tap(t, find.text('Call'));
    expect(find.textContaining('Calling Mr. Imran Khan'), findsOneWidget);
    await _tap(t, find.text('Ms. Priya Menon'));
    await _tap(t, find.text('Message'));
    expect(_loc(t), startsWith('/messages/thread/th_${_aarav}_tch_priya'));
    await _pop(t);
    await _tap(t, find.text('Mr. Imran Khan'));
    await _tap(t, find.text('Request PTM'));
    expect(_loc(t), RoutePaths.ptmWith('tch_imran'));
    expect(find.text('Request a Meeting'), findsWidgets);
    expect(find.text('Mr. Imran Khan'), findsOneWidget);
    Navigator.of(t.element(find.byKey(const Key('ptm-teacher')))).pop();
    await t.pumpAndSettle();
    await _pop(t);

    // class teacher card message + directory help
    await _tap(t, find.byTooltip('Message Mrs. Anita Sharma').first, scroll: false);
    expect(_loc(t), startsWith('/messages/thread/th_${_aarav}_ct'));
    await _pop(t);
    await _show(t, find.text('Directory Help'));
    await _tap(t, find.text('Directory Help'));
    await _tap(t, find.text('Call Reception'));
    expect(find.textContaining('Calling Reception'), findsOneWidget);

    // follows the child switcher
    await t.scrollUntilVisible(find.text('Subject Faculty'), -300, scrollable: _vScroll());
    await _tap(t, find.byKey(const Key('child-pill')), scroll: false);
    await _tap(t, find.byKey(const ValueKey('child-chip-stu_ananya')), scroll: false);
    expect(find.text('Mr. Vikram Nair, M.Lib.'), findsOneWidget);
    expect(find.text('Academic instructors for Class 8-C'), findsOneWidget);
  });
}
