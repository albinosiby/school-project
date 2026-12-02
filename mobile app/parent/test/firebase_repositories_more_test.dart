import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart'
    show ActionCodeSettings, FirebaseAuth, FirebaseAuthException, UserCredential;
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:google_sign_in/google_sign_in.dart' show GoogleSignInException, GoogleSignInExceptionCode;
import 'package:parent_app/constants/app_constants.dart';
import 'package:parent_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:parent_app/modules/institutions/repositories/firebase_institution_repository.dart';
import 'package:parent_app/modules/behaviour/repositories/firebase_behaviour_repository.dart';
import 'package:parent_app/modules/family/repositories/firebase_family_repository.dart';
import 'package:parent_app/modules/fees/models/fee_models.dart';
import 'package:parent_app/modules/fees/repositories/firebase_fee_repository.dart';
import 'package:parent_app/modules/leave/repositories/firebase_leave_repository.dart';
import 'package:parent_app/modules/notices/repositories/firebase_notice_repository.dart';
import 'package:parent_app/modules/notifications/models/notification_models.dart';
import 'package:parent_app/modules/notifications/repositories/firebase_notification_repository.dart';
import 'package:parent_app/modules/profile/repositories/firebase_profile_repository.dart';
import 'package:parent_app/modules/ptm/models/ptm_models.dart';
import 'package:parent_app/modules/ptm/repositories/firebase_ptm_repository.dart';
import 'package:parent_app/modules/student/models/certificate_models.dart';
import 'package:parent_app/modules/student/repositories/firebase_student_repository.dart';
import 'package:parent_app/modules/teachers/models/teacher_models.dart';
import 'package:parent_app/modules/teachers/repositories/firebase_teachers_repository.dart';
import 'package:parent_app/utils/exceptions/app_exception.dart';
import 'package:parent_app/utils/services/firebase/google_auth_service.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'package:parent_app/utils/services/firebase/push_service.dart';
import 'package:parent_app/utils/services/local_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'helpers/pump_app.dart';

/// The Firestore repositories not covered by firebase_repositories_test.dart, against an in-memory Firestore laid out
/// as in data contract §13.
void main() {
  late FakeFirebaseFirestore db;
  late MockFirebaseAuth auth;
  late ParentSession session;
  late LocalStorageService storage;
  const sid = 'sch_1', uid = 'par_1', child = 'stu_101';

  Future<void> put(String col, String id, Map<String, dynamic> data) => db.doc('schools/$sid/$col/$id').set(data);
  Future<Map<String, dynamic>> get(String col, String id) async =>
      (await db.doc('schools/$sid/$col/$id').get()).data() ?? {};
  Matcher appError(String text) => throwsA(isA<AppException>().having((e) => e.message, 'message', contains(text)));

  setUp(() async {
    SharedPreferences.setMockInitialValues({});
    storage = LocalStorageService();
    await storage.init();
    db = FakeFirebaseFirestore();
    auth = MockFirebaseAuth(
      signedIn: true,
      mockUser: MockUser(uid: uid, email: 'rahul@example.com'),
    );
    session = ParentSession(db: db, auth: auth);
    await db.doc('users/$uid').set({
      'schoolId': sid,
      'role': 'parent',
      'email': 'rahul@example.com',
      'name': 'Mr. Rahul Sharma',
      'studentIds': [child],
      'classIds': ['cls_10B'],
      'grns': ['GIS-9200'],
    });
    await put('students', child, {
      'name': 'Aarav Sharma',
      'grade': '10',
      'section': 'B',
      'classId': 'cls_10B',
      'roll': 7,
      'grn': 'GIS-9200',
      'guardian': 'Mr. Rahul Sharma',
      'relation': 'Father',
      'phone': '+91 98100 00001',
      'address': '12 Park Street',
      'dob': '2010-08-14',
      'gender': 'Male',
      'bloodGroup': 'B+',
      'guardianUids': [uid],
    });
    await put('classes', 'cls_10B', {
      'grade': '10',
      'section': 'B',
      'classTeacherId': 'stf_025',
      'classTeacher': 'Mrs. Anita Sharma',
      'room': '204',
    });
    await put('school', 'school', {'name': 'Greenfield International School', 'academicYear': '2026-27'});
    for (final (i, t, s) in [
      (1, 'stf_025', 'Mathematics'),
      (2, 'stf_010', 'English'),
      (3, 'stf_003', 'Physical Education'),
    ]) {
      await db.collection('schools/$sid/ops_periods').add({
        'classId': 'cls_10B',
        'day': 'Mon',
        'period': i,
        'subject': s,
        'teacherId': t,
        'teacher': {'stf_025': 'Mrs. Anita Sharma', 'stf_010': 'Dr. Isha Joshi', 'stf_003': 'Mr. Vikram Rao'}[t],
      });
    }
    await session.load();
  });

  group('auth', () {
    // a school login that Firebase Auth does not know as an email/password account: signInParent's custom token
    Future<String> schoolToken(String email, String password) async => password == '482916'
        ? 'token'
        : throw AppException(
            message: 'Incorrect email or password. Ask your school if you need a replacement.',
            statusCode: 401,
          );

    test('email + password: signs in to the chosen school, guardian from users / students, no passcode step', () async {
      await auth.signOut();
      final repo = FirebaseAuthRepository(session, ParentPushService());
      final g = await repo.signInWithEmail(schoolId: sid, email: ' rahul@example.com ', password: 'secret');
      expect(g.id, uid);
      expect(g.name, 'Mr. Rahul Sharma');
      expect(g.relation, 'Father');
      expect(g.phone, '+91 98100 00001');
      expect((await repo.currentGuardian())!.id, uid);
      await repo.logout();
      expect(session.schoolId, isEmpty);
      expect(auth.currentUser, isNull);
    });

    test('a school-issued password (not a Firebase Auth password) signs in through signInParent', () async {
      final schoolOnly = _FailingAuth(
        'invalid-credential',
        user: MockUser(uid: uid, email: 'rahul@example.com'),
      );
      final repo = FirebaseAuthRepository(
        ParentSession(db: db, auth: schoolOnly),
        ParentPushService(),
        schoolToken: schoolToken,
      );
      expect((await repo.signInWithEmail(schoolId: sid, email: 'rahul@example.com', password: '482916')).id, uid);
      expect(schoolOnly.currentUser?.uid, uid);
    });

    test('bad credentials, no network, too many attempts, disabled: readable errors', () async {
      Future<void> failsWith(String code, String text) async {
        final repo = FirebaseAuthRepository(
          ParentSession(db: db, auth: _FailingAuth(code)),
          ParentPushService(),
          schoolToken: schoolToken,
        );
        await expectLater(
          repo.signInWithEmail(schoolId: sid, email: 'rahul@example.com', password: 'x'),
          appError(text),
        );
      }

      await failsWith('wrong-password', 'Incorrect email or password.');
      await failsWith('invalid-credential', 'Incorrect email or password.');
      await failsWith('network-request-failed', 'No internet connection. Check your network and try again.');
      await failsWith('too-many-requests', 'Too many attempts. Try again in a few minutes.');
      await failsWith('user-disabled', 'This login has been disabled. Contact the school office.');
    });

    test('a login that is not a parent is signed out again', () async {
      await db.doc('users/$uid').update({'role': 'teacher'});
      final repo = FirebaseAuthRepository(session, ParentPushService());
      await expectLater(
        repo.signInWithEmail(schoolId: sid, email: 'rahul@example.com', password: 'x'),
        appError('not a parent login'),
      );
      expect(auth.currentUser, isNull);
    });

    test('a parent of another school is signed out again', () async {
      await auth.signOut();
      final repo = FirebaseAuthRepository(session, ParentPushService());
      await expectLater(
        repo.signInWithEmail(schoolId: 'sch_2', email: 'rahul@example.com', password: 'secret'),
        appError('This account belongs to a different school. Choose the right school and try again.'),
      );
      expect(auth.currentUser, isNull);
      expect(session.schoolId, isEmpty);
    });

    test('Google: the ID token and chosen school go to the function; its custom token signs the parent in', () async {
      await auth.signOut();
      final google = _FakeGoogle();
      final calls = <String>[];
      Future<String> googleToken(String idToken, String school) async {
        calls.add('$idToken@$school');
        if (school != sid) {
          throw AppException(
            message: 'This account belongs to a different school. Choose the right school and try again.',
          );
        }
        return 'custom-token';
      }

      final repo = FirebaseAuthRepository(session, ParentPushService(), google: google, googleToken: googleToken);
      expect((await repo.signInWithGoogle(schoolId: sid))!.id, uid);
      expect(calls, ['google-id-token@$sid']);
      await repo.logout();
      expect(google.signedOut, isTrue);

      await expectLater(repo.signInWithGoogle(schoolId: 'sch_2'), appError('belongs to a different school'));
      expect(auth.currentUser, isNull);

      google.cancel = true;
      expect(await repo.signInWithGoogle(schoolId: sid), isNull);
      expect(auth.currentUser, isNull);
      expect(calls, hasLength(2));
    });

    test('Google: an email the school never registered is refused and nothing signs in', () async {
      await auth.signOut();
      final repo = FirebaseAuthRepository(
        session,
        ParentPushService(),
        google: _FakeGoogle(),
        googleToken: (_, _) async =>
            throw AppException(message: 'someone@gmail.com is not registered as a parent at this school.'),
      );
      await expectLater(
        repo.signInWithGoogle(schoolId: sid),
        appError('someone@gmail.com is not registered as a parent at this school'),
      );
      expect(auth.currentUser, isNull);
    });

    test('password reset: needs an email, maps Firebase errors', () async {
      final repo = FirebaseAuthRepository(session, ParentPushService());
      expect(repo.sendPasswordReset('rahul'), appError('Enter a valid email address.'));
      await repo.sendPasswordReset('rahul@example.com');
      final limited = FirebaseAuthRepository(
        ParentSession(db: db, auth: _FailingAuth('too-many-requests')),
        ParentPushService(),
      );
      expect(limited.sendPasswordReset('rahul@example.com'), appError('Too many attempts'));
      final unknown = FirebaseAuthRepository(
        ParentSession(db: db, auth: _FailingAuth('user-not-found')),
        ParentPushService(),
      );
      expect(unknown.sendPasswordReset('rahul@example.com'), appError('ask the school office for a new one'));
    });

    test('error codes', () {
      String m(String code) => FirebaseAuthRepository.authMessage(FirebaseAuthException(code: code));
      expect(m('user-disabled'), 'This login has been disabled. Contact the school office.');
      expect(m('network-request-failed'), 'No internet connection. Check your network and try again.');
      expect(m('user-not-found'), 'Incorrect email or password.');
      expect(m('too-many-requests'), 'Too many attempts. Try again in a few minutes.');
    });
  });

  group('school directory', () {
    test('listInstitutions: parsed (bad entries skipped), saved, kept when the refresh fails', () async {
      var fail = false;
      final repo = FirebaseInstitutionRepository(
        storage,
        call: () async {
          if (fail) throw Exception('offline');
          return {
            'institutions': [
              {
                'id': sid,
                'name': 'Greenfield International School',
                'short': 'GIS',
                'city': 'Pune',
                'board': 'CBSE',
                'affiliation': '',
                'logoUrl': 'https://x/logo.png',
              },
              {'id': 'sch_2', 'name': ''},
              'junk',
            ],
          };
        },
      );
      final first = await repo.watchInstitutions().toList();
      expect(first.single.single.subtitle, 'Pune • CBSE');
      expect(first.single.single.logoUrl, 'https://x/logo.png');
      fail = true;
      expect((await repo.watchInstitutions().toList()).single.single.id, sid);
      await storage.remove(AppConstants.institutionsCacheKey);
      await expectLater(repo.watchInstitutions(), emitsError(isA<Exception>()));
    });
  });

  group('family and profile', () {
    test('family follows users/{uid}: a newly linked child appears', () async {
      await put('students', 'stu_102', {
        'name': 'Ananya Sharma',
        'grade': '8',
        'section': 'C',
        'classId': 'cls_8C',
        'roll': 3,
      });
      final seen = <int>[];
      final sub = FirebaseFamilyRepository(session).watchFamily().listen((f) => seen.add(f.children.length));
      await pumpEventQueue();
      expect(seen.last, 1);
      await db.doc('users/$uid').update({
        'studentIds': [child, 'stu_102'],
      });
      await pumpEventQueue();
      expect(seen.last, 2);
      await sub.cancel();
    });

    test('profile: school record, edits refused with the reason, photo kept on the device', () async {
      final repo = FirebaseProfileRepository(session, FirebaseFamilyRepository(session), storage);
      final seen = <int?>[];
      final sub = repo.watchProfile().listen((p) => seen.add(p.photoStyle));
      final p = await repo.watchProfile().first;
      expect(p.guardian.name, 'Mr. Rahul Sharma');
      expect(p.parentId, 'rahul@example.com');
      expect(p.address, '12 Park Street');
      expect(p.phoneVerified, isTrue);
      expect(repo.updateProfile(p), appError('Ask the school office'));
      await repo.setPhoto(3);
      await pumpEventQueue();
      expect(seen.last, 3);
      expect(storage.getString('profile_photo:$uid'), '3');
      await repo.setPhoto(null);
      await pumpEventQueue();
      expect(seen.last, isNull);
      await sub.cancel();
    });
  });

  group('notifications', () {
    setUp(() async {
      await put('par_notifications', 'n_att', {
        'uid': uid,
        'studentId': child,
        'type': 'attendance',
        'title': 'Absence alert',
        'body': 'Aarav was marked absent today',
        'route': '/academics?section=attendance',
        'read': false,
        'at': '2026-10-26T04:00:00Z',
      });
      await put('par_notifications', 'n_fee', {
        'uid': uid,
        'type': 'fees',
        'title': 'Fee due in 3 days',
        'body': '',
        'route': '/fees',
        'read': true,
        'at': '2026-10-25T04:00:00Z',
      });
      await put('par_notifications', 'ntc_n1_$uid', {
        'uid': uid,
        'type': 'notice',
        'title': 'Urgent: Fog advisory',
        'body': 'Late start',
        'route': '/notifications',
        'read': false,
        'at': '2026-10-27T04:00:00Z',
      });
      await put('par_notifications', 'n_other', {
        'uid': 'par_2',
        'type': 'fees',
        'title': 'Not mine',
        'read': false,
        'at': '2026-10-28T04:00:00Z',
      });
      await put('com_notices', 'n1', {'title': 'Fog advisory', 'parentVisible': true, 'urgent': true});
    });

    FirebaseNotificationRepository repo() =>
        FirebaseNotificationRepository(session, FirebaseNoticeRepository(session), storage);

    test('own rows only, newest first, categories, routes and the notice link', () async {
      final list = await repo().watchNotifications().first;
      expect(list.map((n) => n.id), ['ntc_n1_$uid', 'n_att', 'n_fee']);
      expect(list[0].category, NotificationCategory.school);
      expect(list[0].noticeId, 'n1');
      expect(list[0].requiresAck, isTrue);
      expect(list[1].category, NotificationCategory.attendance); // absence alert
      expect(list[1].actionRoute, '/academics?section=attendance');
      expect(list[2].category, NotificationCategory.fees);
      expect(list[2].read, isTrue);
      expect(await repo().watchUnreadCount().first, 2);
    });

    test('mark read, mark all read, hide on this device, acknowledge a notice', () async {
      final r = repo();
      await r.markRead('n_att');
      expect((await get('par_notifications', 'n_att'))['read'], isTrue);
      await r.markAllRead();
      expect((await get('par_notifications', 'ntc_n1_$uid'))['read'], isTrue);
      expect((await get('par_notifications', 'n_other'))['read'], isFalse);
      await r.delete('n_fee');
      expect((await r.watchNotifications().first).map((n) => n.id), isNot(contains('n_fee')));
      expect((await get('par_notifications', 'n_fee')), isNotEmpty); // parents may only set `read`
      await r.acknowledge('ntc_n1_$uid');
      expect((await db.doc('schools/$sid/com_notices/n1/acks/$uid').get()).exists, isTrue);
    });

    test('notice id from the row id', () {
      expect(FirebaseNotificationRepository.noticeIdOf('ntc_abc_def_$uid', uid), 'abc_def');
      expect(FirebaseNotificationRepository.noticeIdOf('n_att', uid), isNull);
    });
  });

  group('notices for the child\'s class', () {
    test('grade labels as the admin web writes them ("Grade 10-B", "Grade 9")', () {
      expect(FirebaseNoticeRepository.forClass([], '10', 'B'), isTrue);
      expect(FirebaseNoticeRepository.forClass(['Grade 10-B'], '10', 'B'), isTrue);
      expect(FirebaseNoticeRepository.forClass(['Grade 10'], '10', 'B'), isTrue);
      expect(FirebaseNoticeRepository.forClass(['10B'], '10', 'B'), isTrue);
      expect(FirebaseNoticeRepository.forClass(['Grade 10-A'], '10', 'B'), isFalse);
      expect(FirebaseNoticeRepository.forClass(['Grade 8-A', 'Grade 9'], '10', 'B'), isFalse);
      expect(FirebaseNoticeRepository.forClass(['Grade 1'], '10', 'B'), isFalse);
    });

    test('a notice for "Grade 10-B" reaches a 10-B parent (was hidden before)', () async {
      await put('com_notices', 'a', {
        'title': 'For 10-B',
        'parentVisible': true,
        'grades': ['Grade 10-B'],
        'sentAt': '2026-10-26T09:00:00Z',
      });
      await put('com_notices', 'b', {
        'title': 'For 10-A',
        'parentVisible': true,
        'grades': ['Grade 10-A'],
        'sentAt': '2026-10-26T09:00:00Z',
      });
      final list = await FirebaseNoticeRepository(session).watchNotices(child).first;
      expect(list.map((n) => n.id), ['a']);
    });

    test('categories from the admin web labels', () {
      expect(FirebaseNoticeRepository.categoryOf({'category': 'Holidays'}).name, 'holiday');
      expect(FirebaseNoticeRepository.categoryOf({'category': 'Academic & Events'}).name, 'event');
      expect(FirebaseNoticeRepository.categoryOf({'category': 'General', 'urgent': true}).name, 'urgent');
    });
  });

  group('student profile and certificates', () {
    test('profile: identity, class teacher, year, attendance and score from published results', () async {
      await put('par_attendance', '${child}_2026-10', {
        'studentId': child,
        'days': {'2026-10-26': 'A', '2026-10-27': 'P', '2026-10-28': 'L', '2026-10-29': 'P'},
      });
      await put('par_results', '${child}_p1', {'studentId': child, 'obtained': 80, 'max': 100});
      await put('par_results', '${child}_p2', {'studentId': child, 'obtained': 70, 'max': 100});
      final p = await FirebaseStudentRepository(session, FakeLauncher()).watchProfile(child).first;
      expect(p.child.name, 'Aarav Sharma');
      expect(p.child.classTeacher, 'Mrs. Anita Sharma');
      expect(p.child.rollNo, 7);
      expect(p.academicYear, '2026-27');
      expect(p.dob, DateTime(2010, 8, 14));
      expect((p.present, p.absent, p.workingDays), (3, 1, 4));
      expect(p.attendancePercent, 75);
      expect(p.cgpa, 7.5);
      expect(p.evaluation, '2 subjects published');
      expect(p.medical.bloodGroup, 'B+');
      expect(p.guardians.single.relation, 'Father');
      expect(p.transport.onBus, isFalse);
    });

    test('request: the doc the office sees; rejected ones are hidden', () async {
      final repo = FirebaseStudentRepository(session, FakeLauncher());
      final c = await repo.requestCertificate(
        childId: child,
        type: CertificateRequestType.bonafide,
        purpose: ' Passport ',
      );
      expect(c.requested, isTrue);
      final d = await get('certificates', c.id);
      expect(d['status'], 'Requested');
      expect(d['type'], 'bonafide');
      expect(d['title'], 'Bonafide Certificate');
      expect(d['purpose'], 'Passport');
      expect(d['classId'], 'cls_10B');
      expect(d['grn'], 'GIS-9200');
      expect(d['parentUid'], uid);
      expect(d.containsKey('refNo'), isFalse);
      await put('certificates', 'rej', {'studentId': child, 'status': 'Rejected', 'title': 'TC'});
      final list = await repo.watchCertificates(child).first;
      expect(list.map((c) => c.id), [c.id]);
    });

    test(
      'download: issued with a file opens it and records the download; without a file / not issued explain why',
      () async {
        final launcher = FakeLauncher();
        final repo = FirebaseStudentRepository(session, launcher);
        await put('certificates', 'c1', {
          'studentId': child,
          'status': 'Issued',
          'title': 'Bonafide',
          'refNo': 'CERT/2026/0001',
          'issuedOn': '2026-10-20',
          'fileUrl': 'https://files.example/c1.pdf',
          'issuer': 'Principal',
        });
        await put('certificates', 'c2', {
          'studentId': child,
          'status': 'Issued',
          'title': 'Character',
          'refNo': 'CERT/2026/0002',
        });
        await put('certificates', 'c3', {'studentId': child, 'status': 'Requested', 'title': 'TC'});
        final c = await repo.recordDownload(childId: child, certificateId: 'c1');
        expect(launcher.opened, ['https://files.example/c1.pdf']);
        expect(c.downloadedAt, isNotNull);
        expect((await get('certificates', 'c1'))['downloadedAt'], isNotNull);
        expect(
          repo.recordDownload(childId: child, certificateId: 'c2'),
          appError('ready to collect from the school office'),
        );
        expect(repo.recordDownload(childId: child, certificateId: 'c3'), appError('still being prepared'));
        final issued = FirebaseStudentRepository.certificateFromDoc('c1', await get('certificates', 'c1'), child);
        expect(issued.refNo, 'CERT/2026/0001');
        expect(issued.issuedOn, DateTime(2026, 10, 20));
        expect(issued.signature, 'Signed by Principal');
      },
    );
  });

  group('teachers', () {
    test('class teacher plus the timetable\'s subject teachers, reachable through Messages', () async {
      final t = await FirebaseTeachersRepository(session).watchTeachers(child).first;
      expect(t.className, '10-B');
      expect(t.classTeacher.id, 'stf_025');
      expect(t.classTeacher.isClassTeacher, isTrue);
      expect(t.classTeacher.designation, 'Class Teacher, 10-B');
      expect(t.classTeacher.room, '204');
      expect(t.classTeacher.category, TeacherCategory.coreSciences);
      expect(t.faculty.map((f) => f.name), ['Dr. Isha Joshi', 'Mr. Vikram Rao']);
      expect(t.faculty.first.category, TeacherCategory.languages);
      expect(t.faculty.last.category, TeacherCategory.electives);
      expect(t.faculty.first.threadId, 'thr_${child}_stf_010');
      expect(t.faculty.first.phone, isEmpty); // staff numbers are not shared with parents
    });
  });

  group('parent-teacher meeting requests (13.7a)', () {
    late int future;
    setUp(() => future = DateTime.now().add(const Duration(days: 2)).millisecondsSinceEpoch);

    FirebasePtmRepository repo() => FirebasePtmRepository(session, FirebaseTeachersRepository(session));
    Future<Map<String, dynamic>> only() async {
      final docs = (await db.collection('schools/$sid/ptm_requests').get()).docs;
      expect(docs, hasLength(1));
      return {'_id': docs.single.id, ...docs.single.data()};
    }

    test('request writes exactly the contract keys, status Requested, id ptr_{uid}_{epochMs}', () async {
      final m = await repo().request(
        childId: child,
        teacherId: 'stf_010',
        mode: MeetingMode.virtual,
        agenda: ' Essay marks ',
        preferred: ' Weekday after 3 pm ',
      );
      expect(m.status, MeetingStatus.requested);
      expect(m.teacherName, 'Dr. Isha Joshi');
      final d = await only();
      final id = d.remove('_id') as String;
      expect(id, matches(RegExp('^ptr_${uid}_[0-9]{10,16}\$')));
      expect(m.id, id);
      expect(d.keys.toSet(), FirebasePtmRepository.createKeys);
      expect(d, {
        'id': id,
        'studentId': child,
        'classId': 'cls_10B',
        'studentName': 'Aarav Sharma',
        'teacherId': 'stf_010',
        'teacher': 'Dr. Isha Joshi',
        'parentUid': uid,
        'parentName': 'Mr. Rahul Sharma',
        'mode': 'Virtual',
        'agenda': 'Essay marks',
        'preferred': 'Weekday after 3 pm',
        'status': 'Requested',
        'requestedAt': d['requestedAt'],
        'updatedAt': d['requestedAt'],
        'updatedBy': uid,
      });
      expect(DateTime.parse(d['requestedAt'] as String).isUtc, isTrue);
    });

    test('request without preferred times leaves the key out; In-Person mode; other teachers are refused', () async {
      await repo().request(childId: child, teacherId: 'stf_025', mode: MeetingMode.inPerson, agenda: 'Progress');
      final d = await only();
      expect(d.containsKey('preferred'), isFalse);
      expect(d['mode'], 'In-Person');
      expect(d['teacher'], 'Mrs. Anita Sharma');
      expect(
        repo().request(childId: child, teacherId: 'stf_999', mode: MeetingMode.inPerson, agenda: 'x'),
        appError('does not teach'),
      );
    });

    test('cancel writes only the parent cancel keys; ended states cannot be cancelled; join is recorded', () async {
      final r = repo();
      final m = await r.request(childId: child, teacherId: 'stf_025', mode: MeetingMode.inPerson, agenda: 'Progress');
      final before = await only();
      await r.cancel(childId: child, meetingId: m.id);
      final after = await only();
      final changed = {
        for (final k in after.keys)
          if (before[k] != after[k]) k,
      };
      expect(after.keys.toSet().difference(before.keys.toSet()), {'cancelledBy', 'cancelledAt'});
      expect(changed.difference({'updatedAt'}), {'status', 'cancelledBy', 'cancelledAt'});
      expect(after['status'], 'Cancelled');
      expect(after['cancelledBy'], 'parent');
      expect(after['updatedBy'], uid);
      expect(r.cancel(childId: child, meetingId: m.id), appError('can no longer be cancelled'));
      expect(r.cancel(childId: child, meetingId: 'nope'), appError('can no longer be cancelled'));

      await put('ptm_requests', 'ptr_x_1', {
        'studentId': child,
        'teacherId': 'stf_025',
        'status': 'Scheduled',
        'mode': 'Virtual',
        'startMs': future,
        'mins': 15,
        'link': 'https://meet.google.com/abc-defg-hij',
      });
      await r.recordJoin(childId: child, meetingId: 'ptr_x_1');
      final j = await get('ptm_requests', 'ptr_x_1');
      expect(j['joinedAt'], isNotNull);
      expect(j['updatedBy'], uid);
      await r.recordJoin(childId: child, meetingId: 'missing'); // never throws
    });

    test('watchMeetings: the child\'s requests in every state, with the child\'s teachers', () async {
      await put('ptm_requests', 'a', {
        'studentId': child,
        'teacherId': 'stf_025',
        'teacher': 'Mrs. Anita Sharma',
        'status': 'Requested',
        'mode': 'In-Person',
        'agenda': 'A',
        'requestedAt': '2026-11-01T04:00:00.000Z',
      });
      await put('ptm_requests', 'b', {
        'studentId': child,
        'teacherId': 'stf_010',
        'status': 'Scheduled',
        'mode': 'Virtual',
        'startMs': future,
        'mins': 15,
        'link': 'https://meet.google.com/abc-defg-hij',
        'note': ' Bring the notebook ',
      });
      await put('ptm_requests', 'c', {
        'studentId': child,
        'teacherId': 'stf_025',
        'status': 'Declined',
        'declineReason': 'Away',
      });
      await put('ptm_requests', 'd', {'studentId': 'stu_other', 'teacherId': 'stf_025', 'status': 'Requested'});
      final data = await repo().watchMeetings(child).first;
      expect(data.teachers.map((t) => t.id), containsAll(['stf_025', 'stf_010']));
      expect(data.meetings.map((m) => m.id).toSet(), {'a', 'b', 'c'});
      final now = DateTime.now();
      expect(data.requests(now).single.id, 'a');
      expect(data.upcoming(now).single.id, 'b');
      expect(data.past(now).single.id, 'c');
      final b = data.upcoming(now).single;
      expect(b.title, 'English Progress Discussion');
      expect(b.note, 'Bring the notebook');
      expect(b.canJoinAt(b.start!), isTrue);
    });

    test('meeting mapping: scheduled in person, completed minutes, cancelled by the teacher', () {
      final s = FirebasePtmRepository.meetingFromDoc(
        's1',
        {
          'teacherId': 'stf_025',
          'teacher': 'Mrs. Anita Sharma',
          'mode': 'In-Person',
          'room': 'Room 12',
          'status': 'Scheduled',
          'start': DateTime.fromMillisecondsSinceEpoch(future).toUtc().toIso8601String(),
          'mins': 20,
        },
        child,
        null,
      );
      expect(s.status, MeetingStatus.scheduled);
      expect(s.mode, MeetingMode.inPerson);
      expect(s.room, 'Room 12');
      expect(s.link, isNull);
      expect(s.start!.millisecondsSinceEpoch, future);
      expect(s.end, s.start!.add(const Duration(minutes: 20)));
      final c = FirebasePtmRepository.meetingFromDoc(
        'c1',
        {'teacherId': 'stf_025', 'status': 'Completed', 'minutes': ' Doing well ', 'startMs': 1000, 'mins': 15},
        child,
        null,
      );
      expect(c.status, MeetingStatus.completed);
      expect(c.minutes, 'Doing well');
      final x = FirebasePtmRepository.meetingFromDoc(
        'x1',
        {'teacherId': 'stf_025', 'status': 'Cancelled', 'cancelledBy': 'teacher', 'cancelReason': 'Away'},
        child,
        null,
      );
      expect(x.cancelledByParent, isFalse);
      expect(x.cancelReason, 'Away');
      expect(x.sectionAt(DateTime.now()), MeetingSection.past);
    });
  });

  group('fees: reporting a payment to the school account', () {
    setUp(() async {
      await put('fee_invoices', 'inv_1', {
        'grn': 'GIS-9200',
        'no': 'INV-1001',
        'term': 'Term 2',
        'issued': '2026-10-01',
        'due': '2026-10-15',
        'amount': 30000,
        'paid': 10000,
      });
      await put('school', 'school', {
        'academicYear': '2026-27',
        'bank': {
          'accountName': 'Greenfield School',
          'accountNo': '1234567890',
          'ifsc': 'HDFC0001234',
          'bank': 'HDFC',
          'upiId': 'school@hdfc',
        },
      });
    });

    test(
      'claim doc: upper-case reference, Pending, the child and invoice; shows in the list with the bank account',
      () async {
        final repo = FirebaseFeeRepository(session);
        final c = await repo.reportPayment(
          childId: child,
          invoiceId: 'inv_1',
          amount: 20000,
          mode: TransferMode.upi,
          reference: ' utr123456789 ',
          paidOn: DateTime(2026, 10, 27),
          note: ' paid ',
        );
        expect(c.status, ClaimStatus.pending);
        final d = await get('fee_claims', c.id);
        expect(d['reference'], 'UTR123456789');
        expect(d['mode'], 'UPI');
        expect(d['paidOn'], '2026-10-27');
        expect(d['invoiceNo'], 'INV-1001');
        expect(d['grn'], 'GIS-9200');
        expect(d['parentUid'], uid);
        expect(d['note'], 'paid');
        expect(d['status'], 'Pending');
        final f = await repo.watchFees(child).first;
        expect(f.claims.single.invoiceTitle, 'Term 2 Fees');
        expect(f.bank!.upiId, 'school@hdfc');
      },
    );

    test('refused: no amount, short reference, unknown invoice, a reference already reported', () async {
      final repo = FirebaseFeeRepository(session);
      Future<PaymentClaim> report({double amount = 100, String ref = 'UTR123456789', String inv = 'inv_1'}) =>
          repo.reportPayment(
            childId: child,
            invoiceId: inv,
            amount: amount,
            mode: TransferMode.upi,
            reference: ref,
            paidOn: DateTime(2026, 10, 27),
          );
      expect(report(amount: 0), appError('Enter the amount you paid.'));
      expect(report(ref: 'ab'), appError('Enter the UPI transaction ID (UTR).'));
      expect(report(inv: 'nope'), appError('This instalment was not found.'));
      await report();
      expect(report(ref: 'utr123456789'), appError('already reported'));
    });

    test('a rejected claim frees its reference; verified claims carry the receipt', () async {
      await put('fee_claims', 'cl_1', {
        'studentId': child,
        'invoiceId': 'inv_1',
        'reference': 'UTR999',
        'status': 'Rejected',
        'rejectReason': 'Not received',
        'amount': 5,
        'mode': 'UPI',
        'submittedAt': '2026-10-20T00:00:00Z',
      });
      await put('fee_claims', 'cl_2', {
        'studentId': child,
        'invoiceId': 'inv_1',
        'reference': 'UTR888',
        'status': 'Verified',
        'receiptNo': 'RCPT-77',
        'amount': 5,
        'mode': 'Cheque',
        'submittedAt': '2026-10-21T00:00:00Z',
      });
      final repo = FirebaseFeeRepository(session);
      await repo.reportPayment(
        childId: child,
        invoiceId: 'inv_1',
        amount: 5,
        mode: TransferMode.upi,
        reference: 'UTR999',
        paidOn: DateTime(2026, 10, 27),
      );
      final claims = (await repo.watchFees(child).first).claims;
      final verified = claims.firstWhere((c) => c.id == 'cl_2');
      expect(verified.status, ClaimStatus.verified);
      expect(verified.receiptNo, 'RCPT-77');
      expect(verified.mode, TransferMode.cheque);
      expect(claims.firstWhere((c) => c.id == 'cl_1').reason, 'Not received');
    });

    test('receipts from fee_payments; no gateway and no receipt PDF: both say so', () async {
      await put('fee_payments', 'pay_1', {
        'grn': 'GIS-9200',
        'receiptNo': 'RCPT-1',
        'date': '2026-10-28',
        'amount': 20000,
        'mode': 'UPI · UTR123',
        'invoiceNo': 'INV-1001',
      });
      final repo = FirebaseFeeRepository(session);
      final r = (await repo.watchFees(child).first).receipts.single;
      expect(r.number, 'RCPT-1');
      expect(r.method, PaymentMethod.upi);
      expect(r.reference, 'INV-1001');
      expect(
        repo.pay(childId: child, invoiceIds: ['inv_1'], method: PaymentMethod.upi),
        appError('Pay into the school account'),
      );
      expect(repo.downloadReceipt(r), appError('Receipt RCPT-1 is recorded by the school'));
    });
  });

  group('leave overview and behaviour', () {
    test('leave overview: history plus the attendance base from par_attendance', () async {
      await put('par_attendance', '${child}_2026-10', {
        'studentId': child,
        'days': {'2026-10-26': 'A', '2026-10-27': 'P', '2026-10-28': 'H', '2026-10-29': 'L'},
      });
      final repo = FirebaseLeaveRepository(session);
      await repo.apply(
        childId: child,
        from: DateTime(2026, 11, 4),
        to: DateTime(2026, 11, 4),
        reason: 'Family function',
      );
      final o = await repo.watchOverview(child).first;
      expect(o.history.single.reason, 'Family function');
      expect(o.workingDays, 4);
      expect(o.attendedDays, 2.5);
    });

    test('behaviour: empty until a teacher shares a log (see class_share_test.dart)', () async {
      final repo = FirebaseBehaviourRepository(session);
      final r = await repo.watchReport(child).first;
      expect(r.entries, isEmpty);
      expect(repo.acknowledge(child, 'e1'), appError('Reply to the teacher in Messages'));
    });
  });
}

/// Firebase Auth that rejects email/password sign-in and password reset with [code] (custom tokens still sign in as
/// [user]).
class _FailingAuth extends MockFirebaseAuth {
  _FailingAuth(this.code, {MockUser? user}) : super(mockUser: user);
  final String code;

  @override
  Future<UserCredential> signInWithEmailAndPassword({required String email, required String password}) async =>
      throw FirebaseAuthException(code: code);

  @override
  Future<void> sendPasswordResetEmail({required String email, ActionCodeSettings? actionCodeSettings}) async =>
      throw FirebaseAuthException(code: code);
}

/// Google picker stand-in: returns an ID token, or is cancelled.
class _FakeGoogle extends GoogleAuthService {
  bool cancel = false, signedOut = false;

  @override
  Future<String> idToken(FirebaseAuth auth) async {
    if (cancel) throw const GoogleSignInException(code: GoogleSignInExceptionCode.canceled);
    return 'google-id-token';
  }

  @override
  Future<void> signOut({bool wasGoogle = false}) async => signedOut = true;
}
