// Parent meeting requests (ptm_requests, DATA_CONTRACT §13.7a): validation, the exact keys each teacher step writes
// (firestore.rules use affectedKeys().hasOnly), the repository on both backends, the BLoC and the schedule flow.
import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:teacher_app/config/routes/modules/engage_routes.dart';
import 'package:teacher_app/config/routes/routes.dart';
import 'package:teacher_app/design_system/design_system.dart';
import 'package:teacher_app/di/injection.dart';
import 'package:teacher_app/modules/engage/bloc/engage_notice.dart';
import 'package:teacher_app/modules/engage/bloc/meeting_requests_bloc.dart';
import 'package:teacher_app/modules/engage/bloc/meeting_requests_events.dart';
import 'package:teacher_app/modules/engage/bloc/meeting_requests_states.dart';
import 'package:teacher_app/modules/engage/models/meeting_request_models.dart';
import 'package:teacher_app/modules/engage/repositories/meeting_request_repository.dart';
import 'package:teacher_app/modules/engage/repositories/meeting_request_repository_interface.dart';
import 'package:teacher_app/utils/exceptions/app_exception.dart';
import 'package:teacher_app/utils/services/firebase/store_adapters.dart';
import 'package:teacher_app/utils/services/link_launcher.dart';
import 'package:teacher_app/utils/services/local_database_service.dart';
import 'helpers/fake_gateway.dart';
import 'helpers/firebase_app.dart';
import 'helpers/pump_app.dart';

const _scheduleKeys = {
  'status',
  'mode',
  'start',
  'startMs',
  'mins',
  'room',
  'link',
  'note',
  'scheduledAt',
  'updatedAt',
  'updatedBy',
};
const _declineKeys = {'status', 'declineReason', 'declinedAt', 'updatedAt', 'updatedBy'};
const _cancelKeys = {'status', 'cancelledBy', 'cancelReason', 'cancelledAt', 'updatedAt', 'updatedBy'};
const _createKeys = {
  'id', 'studentId', 'classId', 'studentName', 'teacherId', 'teacher', 'parentUid', 'parentName', 'mode', 'agenda', //
  'status', 'start', 'startMs', 'mins', 'room', 'link', 'note', 'requestedBy', 'requestedAt', 'scheduledAt', //
  'updatedAt', 'updatedBy',
};
const _completeKeys = {'status', 'minutes', 'completedAt', 'updatedAt', 'updatedBy'};

final _now = DateTime(2026, 12, 2, 10, 0);
final _ctx = AdapterContext(schoolId: 's1', staffId: 'stf_025', authUid: 'uid_anita', clock: () => _now);

String _day(int offset) {
  final d = DateTime.now().add(Duration(days: offset));
  return '${d.year}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';
}

Rec _doc(String id, {String status = 'Requested', String teacherId = 'stf_025', Rec extra = const {}}) => {
  'id': id,
  'studentId': 'stu_101',
  'classId': 'cls_10B',
  'studentName': 'Aarav Sharma',
  'teacherId': teacherId,
  'teacher': 'Mrs. Anita Sharma',
  'parentUid': 'par_1',
  'parentName': 'Mr. Sharma',
  'mode': 'In-Person',
  'agenda': 'Maths progress',
  'preferred': 'After 3 pm',
  'status': status,
  'requestedAt': '2026-12-01T08:00:00.000Z',
  'updatedAt': '2026-12-01T08:00:00.000Z',
  'updatedBy': 'par_1',
  ...extra,
};

Rec _scheduled(String id, {String mode = 'In-Person'}) => _doc(
  id,
  status: 'Scheduled',
  extra: {
    'mode': mode,
    'start': '2026-12-05T10:00:00.000Z',
    'startMs': DateTime.utc(2026, 12, 5, 10).millisecondsSinceEpoch,
    'mins': 20,
    'room': mode == 'Virtual' ? '' : 'Room 204',
    'link': mode == 'Virtual' ? 'https://meet.google.com/abc-defg-hij' : '',
    'note': '',
    'scheduledAt': '2026-12-01T09:00:00.000Z',
  },
);

void main() {
  group('validation', () {
    test('Meet link: required, a meet.google.com link, normalised to https', () {
      expect(meetLinkError(''), 'Paste the Google Meet link');
      expect(meetLinkError('https://zoom.us/j/123'), isNotNull);
      expect(meetLinkError('https://meet.google.com/new'), isNotNull, reason: 'the create page is not a meeting');
      expect(meetLinkError('http://meet.google.com.evil.com/abc-defg-hij'), isNotNull);
      expect(meetLinkError('https://meet.google.com/abc-defg-hij'), isNull);
      expect(meetLinkError('meet.google.com/ABC-DEFG-HIJ?authuser=0'), isNull);
      final d = ScheduleDraft(
        mode: MeetingMode.virtual,
        date: _day(1),
        time: '10:00',
        link: 'meet.google.com/ABC-DEFG-HIJ',
      );
      expect(schedulePatch(d, _now)['link'], 'https://meet.google.com/abc-defg-hij');
    });

    test('room is required in person (1–120); reasons 1–500; notes ≤ 2000', () {
      expect(roomError('  '), 'Enter where the parent should come');
      expect(roomError('x' * 121), isNotNull);
      expect(roomError('Room 204'), isNull);
      expect(reasonError('', empty: 'Why?'), 'Why?');
      expect(reasonError('x' * 501), isNotNull);
      expect(reasonError('Exam duty'), isNull);
      expect(minutesError(''), isNull);
      expect(minutesError('x' * 2001), isNotNull);
    });

    test('a draft needs a future start, 5–120 minutes and the place for its mode', () {
      final now = DateTime(2026, 12, 2, 10, 0);
      final ok = ScheduleDraft(mode: MeetingMode.inPerson, date: '2026-12-03', time: '15:00', room: 'Room 204');
      expect(ok.errors(now), isEmpty);
      expect(ok.copyWith(date: '2026-12-02', time: '09:59').errors(now).keys, ['time']);
      expect(ok.copyWith(date: '2026-12-02', time: '10:00').errors(now).keys, [
        'time',
      ], reason: 'now is not in the future');
      expect(ok.copyWith(time: '3 pm').errors(now)['time'], 'Choose a date and time');
      expect(ok.copyWith(room: '').errors(now).keys, ['room']);
      expect(ok.copyWith(mins: 150).errors(now).keys, ['mins']);
      // online: the room is not needed, the link is
      final online = ok.copyWith(mode: MeetingMode.virtual, room: '');
      expect(online.errors(now).keys, ['link']);
      expect(online.copyWith(link: 'https://meet.google.com/abc-defg-hij').errors(now), isEmpty);
    });

    test('a rescheduled draft starts from the meeting; a new one from the parent\'s mode, tomorrow 15:00, 20 min', () {
      final now = DateTime(2026, 12, 2, 10, 0);
      final fresh = ScheduleDraft.of(MeetingRequest.fromJson(_doc('r1', extra: {'mode': 'Virtual'})), now);
      expect((fresh.mode, fresh.date, fresh.time, fresh.mins, fresh.link), ('Virtual', '2026-12-03', '15:00', 20, ''));
      final start = DateTime(2026, 12, 9, 16, 30);
      final again = ScheduleDraft.of(
        MeetingRequest.fromJson(
          _doc(
            'r2',
            status: 'Scheduled',
            extra: {'startMs': start.millisecondsSinceEpoch, 'mins': 45, 'room': 'Lab 2', 'note': 'Hi'},
          ),
        ),
        now,
      );
      expect((again.date, again.time, again.mins, again.room, again.note), ('2026-12-09', '16:30', 45, 'Lab 2', 'Hi'));
    });
  });

  group('patches', () {
    final inPerson = ScheduleDraft(
      mode: MeetingMode.inPerson,
      date: '2026-12-03',
      time: '15:00',
      mins: 30,
      room: ' Room 204 ',
    );

    test('schedule writes both room and link (the unused one empty), start as UTC ISO and startMs', () {
      final p = schedulePatch(inPerson, _now);
      expect(p.keys.toSet(), _scheduleKeys.difference({'updatedAt', 'updatedBy'}));
      final start = DateTime(2026, 12, 3, 15, 0);
      expect(p['start'], start.toUtc().toIso8601String());
      expect(p['start'], endsWith('Z'));
      expect(p['startMs'], start.millisecondsSinceEpoch);
      expect(
        (p['status'], p['mode'], p['mins'], p['room'], p['link'], p['note']),
        ('Scheduled', 'In-Person', 30, 'Room 204', '', ''),
      );
      final v = schedulePatch(
        inPerson.copyWith(
          mode: MeetingMode.virtual,
          link: 'https://meet.google.com/abc-defg-hij',
          note: 'Bring the diary',
        ),
        _now,
      );
      expect(
        (v['mode'], v['room'], v['link'], v['note']),
        ('Virtual', '', 'https://meet.google.com/abc-defg-hij', 'Bring the diary'),
      );
    });

    test('decline, cancel and complete carry only their keys', () {
      expect(declinePatch(' Busy ', _now), {
        'status': 'Declined',
        'declineReason': 'Busy',
        'declinedAt': _now.toUtc().toIso8601String(),
      });
      expect(cancelPatch('Exam duty', _now).keys.toSet(), _cancelKeys.difference({'updatedAt', 'updatedBy'}));
      expect(cancelPatch('Exam duty', _now)['cancelledBy'], 'teacher');
      expect(completePatch('', _now).keys.toSet(), {'status', 'completedAt'});
      expect(completePatch('Agreed on extra practice', _now)['minutes'], 'Agreed on extra practice');
    });
  });

  group('PtmRequestsAdapter', () {
    const a = PtmRequestsAdapter();
    final remote = {
      'ptm_requests': [
        _doc('r_new'),
        _scheduled('r_sch'),
        _doc('r_other', teacherId: 'stf_003'),
        _doc('r_done', status: 'Completed'),
      ],
    };

    test('listens to own requests only', () {
      expect(a.queries(_ctx, {}).single.key, RemoteQuery('ptm_requests', eq: {'teacherId': 'stf_025'}).key);
      expect(a.build(_ctx, remote).map((r) => r['id']), ['r_new', 'r_sch', 'r_done']);
    });

    test('each step writes exactly the keys the rules allow, stamped with the login', () {
      final row = a.build(_ctx, remote).firstWhere((r) => r['id'] == 'r_new');
      final draft = ScheduleDraft(
        mode: MeetingMode.virtual,
        date: '2026-12-03',
        time: '15:00',
        link: 'https://meet.google.com/abc-defg-hij',
      );
      final sch = a.write(_ctx, remote, {...row, ...schedulePatch(draft, _now), 'updatedAt': 'local'}).single;
      expect((sch.collection, sch.id), ('ptm_requests', 'r_new'));
      expect(sch.data.keys.toSet(), _scheduleKeys);
      expect((sch.data['updatedBy'], sch.data['updatedAt']), ('uid_anita', _now.toIso8601String()));
      expect((sch.data['room'], sch.data['link']), ('', 'https://meet.google.com/abc-defg-hij'));
      expect(sch.data.containsKey('teacherId'), isFalse, reason: 'parent-owned fields are never sent back');

      final dec = a.write(_ctx, remote, {...row, ...declinePatch('Busy', _now)}).single;
      expect(dec.data.keys.toSet(), _declineKeys);

      final sRow = a.build(_ctx, remote).firstWhere((r) => r['id'] == 'r_sch');
      expect(a.write(_ctx, remote, {...sRow, ...schedulePatch(draft, _now)}).single.data.keys.toSet(), _scheduleKeys);
      final can = a.write(_ctx, remote, {...sRow, ...cancelPatch('Exam duty', _now)}).single;
      expect(can.data.keys.toSet(), _cancelKeys);
      expect(can.data['cancelledBy'], 'teacher');
      final done = a.write(_ctx, remote, {...sRow, ...completePatch('Notes', _now)}).single;
      expect(done.data.keys.toSet(), _completeKeys);
      final bare = a.write(_ctx, remote, {...sRow, ...completePatch('', _now)}).single;
      expect(bare.data.keys.toSet(), _completeKeys.difference({'minutes'}));
    });

    test('refuses steps the rules do not allow; never creates a request', () {
      final row = a.build(_ctx, remote).firstWhere((r) => r['id'] == 'r_new');
      final sRow = a.build(_ctx, remote).firstWhere((r) => r['id'] == 'r_sch');
      expect(
        () => a.write(_ctx, remote, {...row, ...cancelPatch('x', _now)}),
        throwsStateError,
        reason: 'cancel needs Scheduled',
      );
      expect(() => a.write(_ctx, remote, {...row, ...completePatch('', _now)}), throwsStateError);
      expect(
        () => a.write(_ctx, remote, {...sRow, ...declinePatch('x', _now)}),
        throwsStateError,
        reason: 'decline needs Requested',
      );
      final done = a.build(_ctx, remote).firstWhere((r) => r['id'] == 'r_done');
      expect(() => a.write(_ctx, remote, {...done, 'status': 'Scheduled'}), throwsStateError);
      expect(
        () => a.write(_ctx, remote, {..._doc('r_other', teacherId: 'stf_003'), 'status': 'Declined'}),
        throwsStateError,
      );
      expect(a.write(_ctx, remote, {'id': 'r_unknown', 'status': 'Scheduled'}), isEmpty);
    });
  });

  group('teacher-created meeting', () {
    final now = DateTime(2026, 12, 2, 10, 0);
    final schedule = ScheduleDraft(mode: MeetingMode.inPerson, date: '2026-12-03', time: '15:00', room: 'Room 204');
    final draft = NewMeetingDraft(
      classId: 'cls_10B',
      studentId: 'stu_101',
      studentName: 'Aarav Sharma',
      agenda: ' Pre-board preparation ',
      schedule: schedule,
    );

    test('needs a student and a topic, plus the usual time and place checks', () {
      expect(draft.errors(now), isEmpty);
      expect(draft.copyWith(studentId: '').errors(now).keys, ['student']);
      expect(NewMeetingDraft(schedule: schedule).errors(now).keys, ['student', 'agenda']);
      expect(draft.copyWith(agenda: '  ').errors(now)['agenda'], 'Enter what the meeting is about');
      expect(draft.copyWith(agenda: 'x' * 1001).errors(now).keys, ['agenda']);
      expect(draft.copyWith(schedule: schedule.copyWith(date: '2026-12-01')).errors(now).keys, ['time']);
      expect(draft.copyWith(schedule: schedule.copyWith(room: '')).errors(now).keys, ['room']);
      final online = schedule.copyWith(mode: MeetingMode.virtual, room: '');
      expect(draft.copyWith(schedule: online).errors(now).keys, ['link']);
    });

    test('the doc: id ptr_{staffId}_{ms}, no parent, requestedBy teacher, Scheduled', () {
      final id = teacherMeetingId('stf_025', now);
      expect(id, 'ptr_stf_025_${now.millisecondsSinceEpoch}');
      final d = createMeetingDoc(draft, id: id, staffId: 'stf_025', teacherName: 'Mrs. Anita Sharma', now: now);
      expect(d.keys.toSet(), _createKeys.difference({'updatedAt', 'updatedBy'}));
      expect((d['parentUid'], d['parentName'], d['requestedBy'], d['status']), ('', '', 'teacher', 'Scheduled'));
      expect((d['agenda'], d['room'], d['link'], d['teacherId']), ('Pre-board preparation', 'Room 204', '', 'stf_025'));
    });

    test('the adapter creates with exactly the allowed keys and refuses what the rules would', () {
      const a = PtmRequestsAdapter();
      final remote = {
        ...schoolFixture(),
        'students': [
          ...schoolFixture()['students']!,
          {'id': 'stu_9a', 'name': 'Other Class', 'classId': 'cls_9A'},
        ],
      };
      final id = 'ptr_${fbCtx.staffId}_${now.millisecondsSinceEpoch}';
      final doc = createMeetingDoc(draft, id: id, staffId: fbCtx.staffId, teacherName: '', now: now);
      final w = a.write(fbCtx, remote, {...doc, 'ord': 1, 'parentUid': 'par_1', 'extra': 'x'}).single;
      expect((w.collection, w.id), ('ptm_requests', id));
      expect(w.data.keys.toSet(), _createKeys);
      expect((w.data['parentUid'], w.data['parentName'], w.data['requestedBy']), ('', '', 'teacher'));
      expect((w.data['teacher'], w.data['updatedBy']), ('Mrs. Anita Sharma', fbCtx.authUid));
      final virtual = createMeetingDoc(
        draft.copyWith(
          schedule: schedule.copyWith(mode: MeetingMode.virtual, link: 'https://meet.google.com/abc-defg-hij'),
        ),
        id: id,
        staffId: fbCtx.staffId,
        teacherName: 'T',
        now: now,
      );
      final v = a.write(fbCtx, remote, virtual).single.data;
      expect((v['mode'], v['room'], v['link']), ('Virtual', '', 'https://meet.google.com/abc-defg-hij'));

      expect(() => a.write(fbCtx, remote, {...doc, 'id': 'ptr_stf_003_1'}), throwsStateError, reason: 'own staff id');
      expect(() => a.write(fbCtx, remote, {...doc, 'id': 'meeting_1'}), throwsStateError);
      expect(
        () => a.write(fbCtx, remote, {...doc, 'studentId': 'stu_9a', 'classId': 'cls_9A'}),
        throwsStateError,
        reason: 'not one of her classes',
      );
      expect(
        () => a.write(fbCtx, remote, {...doc, 'classId': 'cls_8C'}),
        throwsStateError,
        reason: 'classId must match',
      );
      expect(() => a.write(fbCtx, remote, {...doc, 'studentId': 'stu_none'}), throwsStateError);
    });
  });

  group('repository on the Firestore backend', () {
    late FakeGateway gw;
    late IMeetingRequestRepository repo;
    setUp(() async {
      final app = await setUpFirebaseApp(
        extra: {
          'ptm_requests': [
            _doc('r_new'),
            _doc('r_new2'),
            _scheduled('r_sch'),
            _scheduled('r_sch2'),
            _scheduled('r_sch3'),
          ],
        },
        warm: ['ptm_requests'],
      );
      gw = app.gw;
      repo = getIt<IMeetingRequestRepository>();
    });

    test('streams the cached requests first', () async {
      final first = await repo.watchAll().first;
      expect(first.map((r) => r.id), containsAll(['r_new', 'r_sch']));
    });

    test('schedule (in person / online), decline, cancel and complete send exactly the allowed keys', () async {
      final from = gw.writes.length;
      await repo.schedule(
        'r_new',
        ScheduleDraft(mode: MeetingMode.inPerson, date: _day(1), time: '15:00', room: 'Room 204'),
      );
      await repo.schedule(
        'r_sch',
        ScheduleDraft(
          mode: MeetingMode.virtual,
          date: _day(2),
          time: '16:00',
          mins: 45,
          link: 'https://meet.google.com/abc-defg-hij',
        ),
      );
      await repo.decline('r_new2', 'Please meet the class teacher');
      await repo.cancel('r_sch2', 'Exam duty that day');
      await repo.complete('r_sch3', minutes: 'Agreed on weekly practice');
      await settle();
      final w = writesTo(gw, 'ptm_requests', from);
      expect(w.map((e) => e.id), ['r_new', 'r_sch', 'r_new2', 'r_sch2', 'r_sch3']);
      expect(w[0].data.keys.toSet(), _scheduleKeys);
      expect((w[0].data['mode'], w[0].data['room'], w[0].data['link']), ('In-Person', 'Room 204', ''));
      expect(w[0].data['startMs'], greaterThan(DateTime.now().millisecondsSinceEpoch));
      expect(w[1].data.keys.toSet(), _scheduleKeys);
      expect((w[1].data['mode'], w[1].data['room'], w[1].data['mins']), ('Virtual', '', 45));
      expect(w[2].data.keys.toSet(), _declineKeys);
      expect(w[3].data.keys.toSet(), _cancelKeys);
      expect(w[4].data.keys.toSet(), _completeKeys);
      for (final e in w) {
        expect(e.data['updatedBy'], fbCtx.authUid);
      }
    });

    test('invalid steps are refused before anything is written', () async {
      final from = gw.writes.length;
      final past = ScheduleDraft(mode: MeetingMode.inPerson, date: _day(-1), time: '15:00', room: 'Room 204');
      await expectLater(repo.schedule('r_new', past), throwsA(isA<AppException>()));
      final noRoom = ScheduleDraft(mode: MeetingMode.inPerson, date: _day(1), time: '15:00');
      await expectLater(repo.schedule('r_new', noRoom), throwsA(isA<AppException>()));
      final badLink = ScheduleDraft(
        mode: MeetingMode.virtual,
        date: _day(1),
        time: '15:00',
        link: 'https://zoom.us/j/1',
      );
      await expectLater(repo.schedule('r_new', badLink), throwsA(isA<AppException>()));
      await expectLater(repo.decline('r_sch', 'Busy'), throwsA(isA<AppException>()));
      await expectLater(repo.cancel('r_new', 'Busy'), throwsA(isA<AppException>()));
      await expectLater(repo.decline('r_new', '  '), throwsA(isA<AppException>()));
      await settle();
      expect(writesTo(gw, 'ptm_requests', from), isEmpty);
    });

    test('a meeting the teacher sets up is created with exactly the allowed keys and shows as upcoming', () async {
      final from = gw.writes.length;
      await repo.create(
        NewMeetingDraft(
          classId: 'cls_10B',
          studentId: 'stu_102',
          agenda: 'Science project',
          schedule: ScheduleDraft(
            mode: MeetingMode.virtual,
            date: _day(2),
            time: '16:00',
            link: 'https://meet.google.com/abc-defg-hij',
          ),
        ),
      );
      final w = writesTo(gw, 'ptm_requests', from).single;
      expect(w.id, matches(RegExp(r'^ptr_stf_025_[0-9]+$')));
      expect(w.data.keys.toSet(), _createKeys);
      expect((w.data['parentUid'], w.data['requestedBy'], w.data['studentName']), ('', 'teacher', 'Ananya Reddy'));
      final rows = await repo.watchAll().first;
      final created = rows.firstWhere((r) => r.id == w.id);
      expect(created.sectionAt(DateTime.now()), MeetingSection.upcoming);

      // a student of a class she does not teach is refused before anything is written
      await expectLater(
        repo.create(
          NewMeetingDraft(
            classId: 'cls_9A',
            studentId: 'stu_x',
            agenda: 'x',
            schedule: ScheduleDraft(mode: MeetingMode.inPerson, date: _day(1), time: '10:00', room: 'R'),
          ),
        ),
        throwsA(isA<AppException>()),
      );
      expect(writesTo(gw, 'ptm_requests', from), hasLength(1));
    });
  });

  group('local backend', () {
    late LocalDatabaseService db;
    setUp(() async => db = await setUpTestApp());

    test('demo requests cover every state; the BLoC splits them into sections', () async {
      final bloc = getIt<MeetingRequestsBloc>()..add(const MeetingRequestsStarted());
      await expectLater(
        bloc.stream,
        emitsThrough(predicate<MeetingRequestsState>((s) => s.status == EngageStatus.loaded)),
      );
      final s = bloc.state;
      expect(s.pending().map((r) => r.studentName), [
        'Dev Khan',
        'Diya Verma',
        'Aarav Sharma',
      ], reason: 'oldest request first');
      expect(s.upcoming().map((r) => r.studentName), ['Arjun Rao', 'Saanvi Patel'], reason: 'soonest first');
      expect(s.past().map((r) => r.status).toSet(), {'Scheduled', 'Completed', 'Declined', 'Cancelled'});

      bloc.add(const MeetingRequestDeclined('ptr_par_stu_104_1', 'Please meet the class teacher'));
      await expectLater(
        bloc.stream,
        emitsThrough(predicate<MeetingRequestsState>((s) => s.notice?.message == 'Request declined')),
      );
      expect(db.byId('ptm_requests', 'ptr_par_stu_104_1')!['status'], 'Declined');
      expect(bloc.state.pending(), hasLength(2));

      bloc.add(const MeetingRequestCancelled('ptr_par_stu_147_1', 'x'));
      await expectLater(
        bloc.stream,
        emitsThrough(
          predicate<MeetingRequestsState>((s) => s.notice?.error == true && s.notice!.message.contains('scheduled')),
        ),
      );
      await bloc.close();
    });

    test('a failed refresh keeps the cached list', () async {
      final repo = _FlakyRepo();
      final bloc = MeetingRequestsBloc(repo)..add(const MeetingRequestsStarted());
      await expectLater(bloc.stream, emitsThrough(predicate<MeetingRequestsState>((s) => s.requests.length == 1)));
      repo.fail();
      await Future<void>.delayed(Duration.zero);
      expect((bloc.state.status, bloc.state.requests.length), (EngageStatus.loaded, 1));
      await bloc.close();
    });

    test('the repository uses an injectable clock', () async {
      final repo = LocalMeetingRequestRepository(getIt<DataStore>(), clock: () => DateTime(2030, 1, 1));
      final d = ScheduleDraft(mode: MeetingMode.inPerson, date: _day(1), time: '15:00', room: 'Room 1');
      await expectLater(
        repo.schedule('ptr_par_stu_101_1', d),
        throwsA(isA<AppException>()),
        reason: 'in the past in 2030',
      );
    });
  });

  group('screen', () {
    late LocalDatabaseService db;
    final launched = <Uri>[];
    setUp(() async {
      db = await setUpTestApp();
      launched.clear();
      final orig = launchExternal;
      launchExternal = (u) async {
        launched.add(u);
        return true;
      };
      addTearDown(() => launchExternal = orig);
    });

    Future<void> pump(WidgetTester t) async {
      final orig = FlutterError.onError;
      FlutterError.onError = (d) {
        if (!d.exceptionAsString().contains('overflowed')) orig?.call(d);
      };
      addTearDown(() => FlutterError.onError = orig);
      await pumpScreen(
        t,
        location: RoutePaths.meetings,
        routes: [
          GoRoute(
            path: RoutePaths.home,
            builder: (_, _) => const Scaffold(body: Text('Home stub')),
          ),
          ...engageRoutes,
        ],
      );
    }

    Finder field(String label) =>
        find.descendant(of: find.widgetWithText(AppTextField, label), matching: find.byType(TextFormField));

    Future<void> tap(WidgetTester t, Finder f) async {
      await t.ensureVisible(f);
      await t.pumpAndSettle();
      await t.tap(f);
      await t.pumpAndSettle();
    }

    testWidgets('requests list, schedule online with validation, then it shows under Upcoming', (t) async {
      await pump(t);
      expect(find.text('Meetings'), findsOneWidget);
      expect(find.text('Dev Khan • 9-A'), findsOneWidget);
      expect(find.text('Schedule'), findsNWidgets(3));
      expect(find.text('Preferred: Weekday after 3 pm'), findsOneWidget);

      await tap(t, find.text('Schedule').first); // Dev Khan, asked in person
      expect(find.text('Schedule meeting'), findsWidgets);
      expect(find.text('Place / room'), findsOneWidget);
      await tap(t, find.widgetWithText(AppButton, 'Schedule meeting'));
      expect(find.text('Enter where the parent should come'), findsOneWidget);

      await tap(t, find.text('Online'));
      expect(find.text('Place / room'), findsNothing);
      await tap(t, find.text('Create a Meet'));
      expect(launched.single.toString(), 'https://meet.google.com/new');

      await t.enterText(field('Google Meet link'), 'https://zoom.us/j/123');
      await tap(t, find.widgetWithText(AppButton, 'Schedule meeting'));
      expect(find.text('Use a Google Meet link like https://meet.google.com/abc-defg-hij'), findsOneWidget);

      await t.enterText(field('Google Meet link'), 'https://meet.google.com/abc-defg-hij');
      await t.enterText(field('Note to parent (optional)'), 'Please bring the test papers');
      await tap(t, find.text('30 min'));
      await tap(t, find.widgetWithText(AppButton, 'Schedule meeting'));

      final row = db.byId('ptm_requests', 'ptr_par_stu_147_1')!;
      expect(
        (row['status'], row['mode'], row['link'], row['room'], row['mins']),
        ('Scheduled', 'Virtual', 'https://meet.google.com/abc-defg-hij', '', 30),
      );
      expect(row['note'], 'Please bring the test papers');
      expect(row['startMs'] as int, greaterThan(DateTime.now().millisecondsSinceEpoch));
      expect(find.textContaining('Meeting scheduled'), findsOneWidget);
      expect(find.text('Schedule'), findsNWidgets(2));

      await tap(t, find.text('Upcoming'));
      expect(find.text('Dev Khan • 9-A'), findsOneWidget);
      expect(find.text('Open Meet'), findsWidgets); // Saanvi's and Dev's (the list builds lazily)
    });

    testWidgets('decline needs a reason; cancel and mark done from Upcoming', (t) async {
      await pump(t);
      await tap(t, find.text('Decline').first);
      await tap(t, find.widgetWithText(AppButton, 'Decline').last);
      expect(find.text('Tell the parent why you are declining'), findsOneWidget);
      await t.enterText(field('Reason'), 'Please meet the class teacher');
      await tap(t, find.widgetWithText(AppButton, 'Decline').last);
      expect(db.byId('ptm_requests', 'ptr_par_stu_147_1')!['declineReason'], 'Please meet the class teacher');

      await tap(t, find.text('Upcoming'));
      expect(find.text('Room 204, North Wing'), findsOneWidget);
      await tap(t, find.widgetWithText(AppButton, 'Mark done').first);
      await tap(t, find.widgetWithText(AppButton, 'Mark done').last);
      expect(db.byId('ptm_requests', 'ptr_par_stu_107_1')!['status'], 'Completed');
      expect(db.byId('ptm_requests', 'ptr_par_stu_107_1')!.containsKey('minutes'), isFalse);

      await tap(t, find.widgetWithText(AppButton, 'Cancel').first);
      await t.enterText(field('Reason'), 'I am on exam duty');
      await tap(t, find.widgetWithText(AppButton, 'Cancel meeting'));
      expect(db.byId('ptm_requests', 'ptr_par_stu_110_1')!['cancelledBy'], 'teacher');
      expect(find.text('No upcoming meetings'), findsOneWidget);
    });

    testWidgets('the FAB schedules a meeting with a student\'s parents without a request', (t) async {
      await pump(t);
      await tap(t, find.byKey(const ValueKey('meeting-new')));
      final save = find.widgetWithText(AppButton, 'Schedule meeting');
      await tap(t, save);
      expect(find.text('Choose the student'), findsOneWidget);
      expect(find.text('Enter what the meeting is about'), findsOneWidget);

      await tap(t, find.text('Class 10–B'));
      await t.enterText(find.descendant(of: find.byType(AppSearchField), matching: find.byType(TextField)), 'Kavya');
      await t.pumpAndSettle();
      await tap(t, find.text('Kavya Menon'));
      expect(find.text('Kavya Menon • Roll 14'), findsOneWidget);
      await t.enterText(field('Topic / agenda'), 'Progress before the pre-boards');
      await t.enterText(field('Place / room'), 'Room 204');
      await tap(t, save);

      final rows = db.list('ptm_requests').where((r) => r['requestedBy'] == 'teacher').toList();
      expect(rows, hasLength(1));
      final r = rows.single;
      expect(r['id'], matches(RegExp(r'^ptr_stf_025_[0-9]+$')));
      expect((r['studentId'], r['classId'], r['parentUid'], r['status']), ('stu_114', 'cls_10B', '', 'Scheduled'));
      expect((r['room'], r['agenda'], r['mode']), ('Room 204', 'Progress before the pre-boards', 'In-Person'));
      expect(find.textContaining('Meeting scheduled. Kavya Menon'), findsOneWidget);

      await tap(t, find.text('Upcoming'));
      expect(find.text('Kavya Menon • 10-B'), findsOneWidget);
    });
  });
}

class _FlakyRepo implements IMeetingRequestRepository {
  final _ctrl = StreamController<List<MeetingRequest>>();
  void fail() => _ctrl.addError(AppException(message: 'offline'));
  @override
  Stream<List<MeetingRequest>> watchAll() {
    _ctrl.add([MeetingRequest.fromJson(_doc('r1'))]);
    return _ctrl.stream;
  }

  @override
  Future<void> schedule(String id, ScheduleDraft draft) async {}
  @override
  Future<void> decline(String id, String reason) async {}
  @override
  Future<void> cancel(String id, String reason) async {}
  @override
  Future<void> complete(String id, {String minutes = ''}) async {}
  @override
  Future<void> create(NewMeetingDraft draft) async {}
}
