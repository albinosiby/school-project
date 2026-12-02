import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuthException;
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/attendance/models/attendance_models.dart';
import 'package:parent_app/modules/attendance/repositories/firebase_attendance_repository.dart';
import 'package:parent_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:parent_app/modules/family/repositories/firebase_family_repository.dart';
import 'package:parent_app/modules/fees/repositories/firebase_fee_repository.dart';
import 'package:parent_app/modules/homework/repositories/firebase_homework_repository.dart';
import 'package:parent_app/modules/homework/models/homework_models.dart';
import 'package:parent_app/modules/homework/repositories/homework_repository_interface.dart';
import 'package:parent_app/modules/leave/models/leave_models.dart';
import 'package:parent_app/modules/leave/repositories/firebase_leave_repository.dart';
import 'package:parent_app/modules/live_classes/repositories/firebase_live_class_repository.dart';
import 'package:parent_app/modules/marks/repositories/firebase_marks_repository.dart';
import 'package:parent_app/modules/messages/models/message_models.dart';
import 'package:parent_app/modules/messages/repositories/firebase_message_repository.dart';
import 'package:parent_app/utils/services/local_storage_service.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:parent_app/modules/notices/repositories/firebase_notice_repository.dart';
import 'package:parent_app/modules/timetable/repositories/firebase_timetable_repository.dart';
import 'package:parent_app/utils/exceptions/app_exception.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'package:parent_app/utils/services/firebase/push_service.dart';

/// Firestore repositories against an in-memory Firestore laid out as in data contract §13.
void main() {
  late FakeFirebaseFirestore db;
  late ParentSession session;
  const sid = 'sch_1', uid = 'par_1', child = 'stu_101';

  CollectionReferenceHelper school(String c) => CollectionReferenceHelper(db, sid, c);

  setUp(() async {
    db = FakeFirebaseFirestore();
    final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid, email: 'rahul@example.com'));
    session = ParentSession(db: db, auth: auth);
    await db.doc('users/$uid').set({
      'schoolId': sid, 'role': 'parent', 'email': 'rahul@example.com', 'name': 'Mr. Rahul Sharma',
      'studentIds': [child], 'classIds': ['cls_10B'], 'grns': ['GIS-9200'],
    });
    await school('students').set(child, {
      'name': 'Aarav Sharma', 'grade': '10', 'section': 'B', 'classId': 'cls_10B', 'roll': 1, 'grn': 'GIS-9200',
      'guardian': 'Mr. Rahul Sharma', 'relation': 'Father', 'phone': '+91 98100 00001', 'guardianUids': [uid, 'par_2'],
    });
    await school('students').set('stu_102', {'name': 'Other Child', 'classId': 'cls_10B', 'grn': 'GIS-9201'});
    await school('classes').set('cls_10B', {'grade': '10', 'section': 'B', 'classTeacherId': 'stf_025', 'classTeacher': 'Mrs. Anita Sharma'});
    await session.load();
  });

  test('a login that is not a parent login is refused', () async {
    await db.doc('users/$uid').update({'role': 'teacher'});
    expect(session.load(), throwsA(isA<AppException>()));
  });

  test('sign-in error codes become readable messages', () {
    expect(FirebaseAuthRepository.authMessage(FirebaseAuthException(code: 'invalid-credential')), 'Incorrect email or password.');
  });

  test('family: guardian from users, children with their class teacher', () async {
    final f = await FirebaseFamilyRepository(session).watchFamily().first;
    expect(f.guardian.name, 'Mr. Rahul Sharma');
    expect(f.guardian.relation, 'Father');
    expect(f.children.single.name, 'Aarav Sharma');
    expect(f.children.single.classTeacher, 'Mrs. Anita Sharma');
    expect(f.children.single.admissionNo, 'GIS-9200');
  });

  test('attendance: month docs become day records', () async {
    await school('par_attendance').set('${child}_2026-10', {
      'studentId': child, 'month': '2026-10', 'days': {'2026-10-26': 'A', '2026-10-27': 'P', '2026-10-24': 'L', '2026-10-23': 'E'},
    });
    final a = await FirebaseAttendanceRepository(session).watchAttendance(child).first;
    expect(a.records.length, 4);
    expect(a.on(DateTime(2026, 10, 26))!.status, AttendanceStatus.absent);
    expect(a.on(DateTime(2026, 10, 23))!.status, AttendanceStatus.leave);
    expect(a.overall.present, 1);
  });

  test('homework: graded submission shows score and remark', () async {
    await school('par_homework').set('${child}_hw_1', {
      'studentId': child, 'homeworkId': 'hw_1', 'title': 'Quadratics', 'subject': 'Mathematics', 'teacher': 'Mrs. Anita Sharma',
      'assigned': '2026-10-20', 'due': '2026-10-25', 'maxMarks': 20, 'submission': {'status': 'graded', 'marks': 18, 'feedback': 'Neat work'},
    });
    final h = (await FirebaseHomeworkRepository(session).watchHomework(child).first).single;
    expect(h.reviewed, isTrue);
    expect(h.submitted, isTrue);
    expect(h.score, '18/20');
    expect(h.remark, 'Neat work');
  });

  test('homework: the hand-in (files, note, time, late) and when it can still be submitted', () async {
    await school('par_homework').set('${child}_hw_2', {
      'studentId': child, 'homeworkId': 'hw_2', 'title': 'Essay', 'subject': 'English', 'teacher': 'Ms. Priya Menon',
      'assigned': '2026-10-20', 'due': '2026-10-25', 'maxMarks': 10, 'status': 'open',
      'submission': {
        'status': 'submitted', 'note': 'Page 2 is the conclusion', 'submittedAt': '2026-10-26T04:30:00.000Z', 'late': true,
        'files': [{'name': 'page1.jpg', 'url': 'https://x/page1.jpg', 'path': 'schools/s/homework/hw_2/$child/1_page1.jpg', 'type': 'image/jpeg', 'size': 204800}],
      },
    });
    await school('par_homework').set('${child}_hw_3', {
      'studentId': child, 'homeworkId': 'hw_3', 'title': 'Closed', 'subject': 'Science', 'teacher': 'T', 'assigned': '2026-10-01', 'due': '2026-10-05',
      'status': 'closed', 'submission': {'status': 'pending'},
    });
    final list = await FirebaseHomeworkRepository(session).watchHomework(child).first;
    final h = list.firstWhere((x) => x.id == 'hw_2');
    expect(h.studentId, child);
    expect(h.submitted, isTrue);
    expect(h.late, isTrue);
    expect(h.note, 'Page 2 is the conclusion');
    expect(h.submittedAt, DateTime.parse('2026-10-26T04:30:00.000Z').toLocal());
    expect(h.files.single.name, 'page1.jpg');
    expect(h.files.single.isImage, isTrue);
    expect(h.files.single.sizeLabel, '200 KB');
    expect(h.canSubmit, isTrue, reason: 'open and not graded: can be replaced');
    final closed = list.firstWhere((x) => x.id == 'hw_3');
    expect(closed.open, isFalse);
    expect(closed.canSubmit, isFalse);
  });

  test('homework hand-in limits and storage-safe names', () {
    const pdf = PickedHandin(name: 'work.pdf', mime: 'application/pdf', size: 1000, bytes: [1]);
    expect(handinProblem(const [], ''), 'Add at least one photo or PDF.');
    expect(handinProblem(const [pdf], ''), isNull);
    expect(handinProblem(const [PickedHandin(name: 'big.pdf', mime: 'application/pdf', size: 16 * 1024 * 1024)], ''), contains('15 MB'));
    expect(handinProblem(const [PickedHandin(name: 'a.docx', mime: 'application/msword', size: 10)], ''), contains('only photos and PDF'));
    expect(handinProblem(List.filled(11, pdf), ''), contains('at most 10'));
    expect(handinProblem(const [pdf], 'x' * 501), contains('500'));
    expect(safeHandinName('/tmp/My Homework (1).jpg'), 'My_Homework__1_.jpg');
    expect(safeHandinName('${'a' * 100}.pdf').length, 80);
    expect(PickedHandin.mimeOf('scan.HEIC'), 'image/heic');
  });

  test('marks: published papers grouped per exam cycle', () async {
    for (final (s, o) in [('Mathematics', 88), ('Science', 76)]) {
      await school('par_results').set('${child}_p_$s', {
        'studentId': child, 'paperId': 'p_$s', 'cycleId': 'cyc_1', 'exam': 'Term 1 Mid-Term', 'subject': s, 'date': '2026-09-20', 'obtained': o, 'max': 100,
      });
    }
    final r = (await FirebaseMarksRepository(session).watchExams(child).first).single;
    expect(r.name, 'Term 1 Mid-Term');
    expect(r.subjects.length, 2);
    expect(r.obtained, 164);
    expect(r.max, 200);
  });

  test('timetable: class periods get bell times', () async {
    await school('ops_periods').add({'classId': 'cls_10B', 'day': 'Mon', 'period': 3, 'subject': 'Mathematics', 'teacher': 'Mrs. Anita Sharma', 'room': '204'});
    await school('ops_periods').add({'classId': 'cls_9A', 'day': 'Mon', 'period': 1, 'subject': 'Other class', 'teacher': '', 'room': ''});
    final w = await FirebaseTimetableRepository(session).watchWeek(child).first;
    expect(w.periods.single.subject, 'Mathematics');
    expect(w.periods.single.weekday, 1);
    expect(w.periods.single.startMinute, 10 * 60 + 15);
  });

  test('fees: invoices matched on the child grn', () async {
    await school('fee_invoices').set('inv_1', {
      'grn': 'GIS-9200', 'term': 'Term 2', 'issued': '2026-10-01', 'due': '2026-10-15', 'amount': 30000, 'paid': 10000,
      'lines': [{'label': 'Tuition', 'amount': 25000}, {'label': 'Lab', 'amount': 5000}],
    });
    await school('fee_invoices').set('inv_2', {'grn': 'GIS-9201', 'amount': 1, 'issued': '2026-10-01', 'due': '2026-10-15'});
    final f = await FirebaseFeeRepository(session).watchFees(child).first;
    expect(f.invoices.single.title, 'Term 2 Fees');
    expect(f.balance, 20000);
  });

  test('notices: parent-visible, filtered by grade, acknowledgement recorded', () async {
    await school('com_notices').set('n1', {'title': 'Fog advisory', 'body': 'Late start', 'parentVisible': true, 'urgent': true, 'sentAt': '2026-10-26T09:00:00', 'author': 'Principal'});
    await school('com_notices').set('n2', {'title': 'Grade 6 trip', 'parentVisible': true, 'grades': ['6'], 'sentAt': '2026-10-25T09:00:00'});
    await school('com_notices').set('n3', {'title': 'Staff only', 'parentVisible': false});
    final repo = FirebaseNoticeRepository(session);
    final list = await repo.watchNotices(child).first;
    expect(list.map((n) => n.id), ['n1']);
    expect(list.single.needsAction, isTrue);
    await repo.acknowledge('n1');
    expect((await db.doc('schools/$sid/com_notices/n1/acks/$uid').get()).exists, isTrue);
    expect((await repo.watchNotices(child).first).single.acknowledged, isTrue);
  });

  test('live classes: class sessions only, drafts hidden, join recorded', () async {
    await school('live_classes').set('lc1', {'classId': 'cls_10B', 'title': 'Algebra revision', 'subject': 'Mathematics', 'date': '2026-10-28', 'time': '16:00', 'mins': 40, 'link': 'https://meet.google.com/abc-defg-hij', 'status': 'scheduled', 'teacher': 'Mrs. Anita Sharma'});
    await school('live_classes').set('lc2', {'classId': 'cls_10B', 'title': 'Draft', 'date': '2026-10-29', 'time': '16:00', 'link': 'https://meet.google.com/x', 'status': 'Draft'});
    final repo = FirebaseLiveClassRepository(session);
    final list = await repo.watchLiveClasses(child).first;
    expect(list.single.id, 'lc1');
    expect(list.single.start, DateTime(2026, 10, 28, 16));
    await repo.recordJoin('lc1');
    expect((await db.doc('schools/$sid/live_classes/lc1/joins/$uid').get()).data()!['role'], 'parent');
  });

  test('leave: request carries what the teacher app shows, decision comes back', () async {
    final repo = FirebaseLeaveRepository(session);
    final r = await repo.apply(childId: child, from: DateTime(2026, 10, 28), to: DateTime(2026, 10, 29), reason: 'Fever, doctor advised rest');
    final doc = (await db.doc('schools/$sid/student_leaves/${r.id}').get()).data()!;
    expect(doc['status'], 'Pending');
    expect(doc['parentUid'], uid);
    expect(doc['classId'], 'cls_10B');
    expect(doc['cat'], 'medical');
    expect(doc['daysLabel'], '2 Days');
    expect(doc['by'], 'Mr. Rahul Sharma (Father)');
    await db.doc('schools/$sid/student_leaves/${r.id}').update({'status': 'Approved', 'decisionNote': 'Get well soon'});
    final back = (await repo.watchLeaves(child).first).single;
    expect(back.status, LeaveStatus.approved);
    expect(back.reviewerNote, 'Get well soon');
  });

  test('leave: the uploaded slip and the excusal count are read back; a bad file is refused before any upload', () async {
    await db.doc('schools/$sid/student_leaves/lv_slip').set({
      'studentId': child, 'classId': 'cls_10B', 'from': '2026-11-02', 'to': '2026-11-03', 'reason': 'Fever', 'cat': 'medical', 'status': 'Approved',
      'attachmentName': 'slip.pdf', 'excusedMarks': 6,
      'attachment': {'name': 'slip.pdf', 'url': 'https://files.example/slip.pdf', 'path': 'schools/$sid/leave-slips/cls_10B/$child/1_slip.pdf', 'type': 'application/pdf', 'size': 2048},
    });
    final r = (await FirebaseLeaveRepository(session).watchLeaves(child).first).single;
    expect(r.attachment, 'slip.pdf');
    expect(r.attachmentUrl, 'https://files.example/slip.pdf');
    expect(r.attachmentType, 'application/pdf');
    expect(r.excusedMarks, 6);

    // an old request with only a name: no url to open
    await db.doc('schools/$sid/student_leaves/lv_slip').update({'attachment': null, 'excusedMarks': null});
    final old = (await FirebaseLeaveRepository(session).watchLeaves(child).first).single;
    expect(old.attachment, 'slip.pdf');
    expect(old.attachmentUrl, isNull);
    expect(old.excusedMarks, isNull);

    const tooBig = LeaveSlipFile(name: 'scan.pdf', mime: 'application/pdf', size: 11 * 1024 * 1024);
    await expectLater(
      FirebaseLeaveRepository(session).apply(childId: child, from: DateTime(2026, 11, 5), to: DateTime(2026, 11, 5), reason: 'Fever', attachment: tooBig),
      throwsA(isA<AppException>().having((e) => e.message, 'message', 'scan.pdf is larger than 10 MB.')),
    );
    expect((await db.collection('schools/$sid/student_leaves').get()).docs.length, 1);
  });

  test('leave slip files: type from the name, size label, Storage-safe name', () {
    const photo = LeaveSlipFile(name: 'IMG 0001.HEIC', mime: '', size: 860 * 1024);
    expect(photo.type, 'image/heic');
    expect(photo.problem, isNull);
    expect(photo.sizeLabel, '860 KB');
    expect(const LeaveSlipFile(name: 'x', mime: 'image/png', size: 5).type, 'image/png');
    expect(const LeaveSlipFile(name: 'x.txt', mime: 'text/plain', size: 5).problem, 'Attach a photo (JPG, PNG, HEIC) or a PDF.');
    expect(const LeaveSlipFile(name: 'empty.pdf', mime: 'application/pdf', size: 0).problem, 'empty.pdf is empty.');
    expect(LeaveSlipFile.safeName('Dr. Rao (slip) #2.pdf'), 'Dr._Rao__slip___2.pdf');
    expect(LeaveSlipFile.safeName('${'a' * 100}.pdf').length, 80);
  });

  test('messages: contacts from the timetable, start a thread with every guardian, send, read resets own counter', () async {
    SharedPreferences.setMockInitialValues({});
    final storage = LocalStorageService();
    await storage.init();
    await school('ops_periods').add({'classId': 'cls_10B', 'day': 'Mon', 'period': 1, 'subject': 'Mathematics', 'teacher': 'Mrs. Anita Sharma', 'teacherId': 'stf_025'});
    await school('ops_periods').add({'classId': 'cls_10B', 'day': 'Mon', 'period': 2, 'subject': 'English', 'teacher': 'Dr. Isha Joshi', 'teacherId': 'stf_010'});
    final repo = FirebaseMessageRepository(session, storage);
    final contacts = await repo.watchContacts(child).first;
    expect(contacts.first.id, 'stf_025'); // class teacher first
    expect(contacts.first.kind, ContactKind.classTeacher);
    expect(contacts.map((c) => c.id), containsAll(['stf_025', 'stf_010']));

    final t = await repo.startThread(const NewMessageRequest(childId: child, contactId: 'stf_025', category: MessageCategory.academic, subject: 'Calculator', body: ' Will Aarav need a calculator? '));
    expect(t.id, 'thr_${child}_stf_025');
    final doc = (await db.doc('schools/$sid/msg_threads/${t.id}').get()).data()!;
    expect(doc['parentUids'], containsAll([uid, 'par_2']));
    expect(doc['teacher'], 'Mrs. Anita Sharma');
    expect(doc['role'], 'Class Teacher');
    final m = (await db.collection('schools/$sid/msg_messages').get()).docs.single.data();
    expect(m['from'], 'parent');
    expect(m['text'], '[Academic Query] Calculator\nWill Aarav need a calculator?');

    await db.doc('schools/$sid/msg_threads/${t.id}').update({'unreadParent': 2, 'unreadTeacher': 1});
    expect(await repo.watchUnreadCount(child).first, 1);
    await repo.setPinned(t.id, true);
    expect((await repo.watchOverview(child).first).threads.single.pinned, isTrue);
    await repo.watchConversation(t.id).first;
    await Future<void>.delayed(Duration.zero);
    final after = (await db.doc('schools/$sid/msg_threads/${t.id}').get()).data()!;
    expect(after['unreadParent'], 0);
    expect(after['unreadTeacher'], 1);

    final d = await repo.saveDraft(MessageDraft(id: '', childId: child, updatedAt: DateTime.now(), body: 'later'));
    expect((await repo.watchOverview(child).first).drafts.single.body, 'later');
    await repo.deleteDraft(d.id);
    expect((await repo.watchOverview(child).first).drafts, isEmpty);
  });

  test('stored UTC times are shown in local time; writes are UTC', () {
    final t = parseTime('2026-10-26T22:54:17.000Z')!;
    expect(t.isUtc, isFalse);
    expect(t, DateTime.utc(2026, 10, 26, 22, 54, 17).toLocal());
    expect(nowUtc(), endsWith('Z'));
  });

  test('notices: the open list updates as soon as the parent acknowledges', () async {
    await school('com_notices').set('n1', {'title': 'Fog advisory', 'parentVisible': true, 'urgent': true, 'sentAt': '2026-10-26T09:00:00Z'});
    final repo = FirebaseNoticeRepository(session);
    final seen = <bool>[];
    final sub = repo.watchNotices(child).listen((l) => seen.add(l.single.acknowledged));
    await Future<void>.delayed(const Duration(milliseconds: 200));
    await repo.acknowledge('n1');
    await Future<void>.delayed(const Duration(milliseconds: 200));
    await sub.cancel();
    expect(seen.first, isFalse);
    expect(seen.last, isTrue);
  });

  test('push service works without Firebase (tests, web)', () async {
    final push = ParentPushService();
    await push.start(uid);
    await push.stop();
  });
}

/// Writes into `schools/{sid}/{collection}`.
class CollectionReferenceHelper {
  CollectionReferenceHelper(this.db, this.sid, this.name);
  final FakeFirebaseFirestore db;
  final String sid, name;
  Future<void> set(String id, Map<String, dynamic> data) => db.doc('schools/$sid/$name/$id').set(data);
  Future<void> add(Map<String, dynamic> data) => db.collection('schools/$sid/$name').add(data);
}
