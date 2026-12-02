import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/modules/behaviour/models/behaviour_models.dart';
import 'package:parent_app/modules/behaviour/repositories/firebase_behaviour_repository.dart';
import 'package:parent_app/modules/documents/models/document_request_models.dart';
import 'package:parent_app/modules/documents/repositories/document_request_repository_interface.dart';
import 'package:parent_app/modules/documents/repositories/firebase_document_request_repository.dart';
import 'package:parent_app/modules/documents/screens/upload_document_sheet.dart';
import 'package:parent_app/modules/homework/models/homework_models.dart';
import 'package:parent_app/modules/homework/screens/handin_sheet.dart' show HandinSource;
import 'package:parent_app/utils/exceptions/app_exception.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'helpers/pump_app.dart';

/// Behaviour logs and document requests teachers share with parents (server: website/functions/classShare.js).
void main() {
  group('Firestore', () {
    late FakeFirebaseFirestore db;
    late ParentSession session;
    const sid = 'sch_1', uid = 'par_1', child = 'stu_101';
    Future<void> put(String col, String id, Map<String, dynamic> data) => db.doc('schools/$sid/$col/$id').set(data);

    setUp(() async {
      db = FakeFirebaseFirestore();
      session = ParentSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)));
      await db.doc('users/$uid').set({'schoolId': sid, 'role': 'parent', 'studentIds': [child], 'classIds': ['cls_10B']});
      await session.load();
    });

    test('behaviour: the shared logs of the child, newest first, as praise and guidance entries', () async {
      await put('par_behaviour', 'bh1', {
        'logId': 'bh1', 'studentId': child, 'kind': 'praise', 'badge': 'Peer Tutoring', 'context': 'Algebra', 'note': 'Coached two classmates',
        'merits': 10, 'teacher': 'Mrs. Rao', 'teacherId': 'stf_1', 'nominated': true, 'at': '2026-11-20T05:00:00.000Z',
        'evidence': {'name': 'cert.pdf', 'url': 'https://f/cert.pdf', 'path': 'schools/$sid/behaviour/stf_1/bh1/1_cert.pdf', 'type': 'application/pdf'},
      });
      await put('par_behaviour', 'bh2', {
        'logId': 'bh2', 'studentId': child, 'kind': 'flag', 'badge': 'Late Arrival', 'context': 'General', 'note': 'Late three times', 'merits': 5,
        'teacher': 'Mr. Khan', 'at': '2026-11-25T05:00:00.000Z', 'evidence': null,
      });
      await put('par_behaviour', 'bh3', {'logId': 'bh3', 'studentId': 'stu_999', 'kind': 'praise', 'badge': 'Other child', 'at': '2026-11-26T05:00:00.000Z'});
      final r = await FirebaseBehaviourRepository(session).watchReport(child).first;
      expect(r.entries.map((e) => e.id), ['bh2', 'bh1']);
      final flag = r.entries.first, praise = r.entries.last;
      expect(flag.kind, ConductKind.guidance);
      expect(flag.merits, 0, reason: 'merits only for praise');
      expect(flag.tags, isEmpty, reason: '"General" context is not a tag');
      expect(flag.needsAck, isFalse);
      expect(praise.title, 'Peer Tutoring');
      expect(praise.badge, 'Praise');
      expect(praise.merits, 10);
      expect(praise.tags, ['Algebra']);
      expect(praise.commendation, isTrue);
      expect(praise.evidenceName, 'cert.pdf');
      expect(praise.evidenceUrl, 'https://f/cert.pdf');
      expect(r.praiseStars, 1);
      expect(r.meritsLogged, 10);
      expect(r.rank, 0);
    });

    test('documents: the child\'s requests with their state and the upload', () async {
      await put('par_doc_requests', 'dr1', {
        'requestId': 'dr1', 'studentId': child, 'doc': 'Birth Certificate', 'due': '2026-12-05', 'priority': 'Urgent', 'note': 'Self-attested',
        'teacher': 'Mrs. Rao', 'status': 'pending', 'submission': null,
      });
      await put('par_doc_requests', 'dr2', {
        'requestId': 'dr2', 'studentId': child, 'doc': 'Aadhaar Card Copy', 'due': '2026-12-01', 'status': 'reupload', 'reuploadNote': 'Back side missing',
        'submission': {'files': [{'name': 'front.jpg', 'url': 'https://f/front.jpg', 'type': 'image/jpeg', 'size': 2048}], 'submittedAt': '2026-11-25T05:00:00.000Z'},
      });
      await put('par_doc_requests', 'dr3', {'requestId': 'dr3', 'studentId': child, 'doc': 'Marksheet', 'status': 'received', 'receivedAt': '2026-11-20T05:00:00.000Z'});
      final list = await FirebaseDocumentRequestRepository(session).watchRequests(child).first;
      expect(list.map((r) => r.id), ['dr2', 'dr1', 'dr3'], reason: 'asked again first, received last');
      expect(list[0].status, DocRequestStatus.reupload);
      expect(list[0].reuploadNote, 'Back side missing');
      expect(list[0].files.single.name, 'front.jpg');
      expect(list[1].urgent, isTrue);
      expect(list[1].labelAt(DateTime(2026, 12, 6)), 'Overdue');
      expect(list[1].labelAt(DateTime(2026, 11, 30)), 'Upload needed');
      expect(list[2].canUpload, isFalse);
      expect(list[2].labelAt(DateTime(2026, 11, 30)), 'Received');
    });

    test('documents: upload stores the files under the request, then writes par_doc_submissions', () async {
      final paths = <String>[];
      final repo = FirebaseDocumentRequestRepository(session, uploader: (path, f, mime) async {
        paths.add(path);
        return 'https://files.test/${f.name}';
      });
      await repo.upload(
        childId: child, requestId: 'dr1', note: ' Both sides ',
        files: const [PickedHandin(name: 'My scan (1).pdf', mime: 'application/pdf', size: 2048, bytes: [1])],
      );
      expect(paths.single, matches(RegExp(r'^schools/sch_1/doc-requests/dr1/\d+_My_scan__1_\.pdf$')));
      final doc = (await db.doc('schools/$sid/par_doc_submissions/dr1').get()).data()!;
      expect(doc.keys.toSet(), {'studentId', 'requestId', 'uid', 'files', 'note', 'submittedAt', 'updatedAt'}, reason: 'what the rules allow');
      expect(doc['studentId'], child);
      expect(doc['uid'], uid);
      expect(doc['note'], 'Both sides');
      expect((doc['files'] as List).single, containsPair('url', 'https://files.test/My scan (1).pdf'));
      expect(repo.upload(childId: child, requestId: 'dr1', files: const []), throwsA(isA<AppException>()));
    });
  });

  test('upload limits', () {
    PickedHandin f(String name, {int size = 10, String mime = 'image/jpeg'}) => PickedHandin(name: name, mime: mime, size: size);
    expect(docUploadProblem(const [], ''), 'Add a photo or PDF of the document.');
    expect(docUploadProblem([f('a.jpg')], ''), isNull);
    expect(docUploadProblem([for (var i = 0; i < 6; i++) f('$i.jpg')], ''), 'Upload at most 5 files.');
    expect(docUploadProblem([f('a.exe', mime: 'application/x-msdownload')], ''), contains('only photos and PDF'));
    expect(docUploadProblem([f('a.jpg', size: PickedHandin.maxBytes + 1)], ''), contains('larger than 15 MB'));
    expect(docUploadProblem([f('a.jpg')], 'x' * 301), contains('300'));
  });

  group('screens (demo data)', () {
    setUp(() async => setUpTestApp(signedIn: true));

    testWidgets('Documents: lists the requests and uploads a PDF; the request shows as sent', (tester) async {
      docPickerOverride = (source) async => [
        PickedHandin(name: source == HandinSource.pdf ? 'fitness.pdf' : 'photo.jpg', mime: source == HandinSource.pdf ? 'application/pdf' : 'image/jpeg', size: 2048, bytes: const [1]),
      ];
      addTearDown(() => docPickerOverride = null);
      await pumpApp(tester, location: RoutePaths.documents);
      expect(find.text('Medical Fitness Certificate'), findsOneWidget);
      expect(find.text('The back side is missing. Please upload both sides.'), findsOneWidget);
      expect(find.text('Upload again'), findsWidgets);
      // grouped To upload / Sent / Received: the received one is further down
      await tester.scrollUntilVisible(find.text('Received'), 250, scrollable: find.byType(Scrollable).first);
      expect(find.text('Received'), findsOneWidget);

      final upload = find.byKey(Key('doc-upload-dr_${DemoData.aarav.id}_1'));
      await tester.ensureVisible(upload);
      await tester.pumpAndSettle();
      await tester.tap(upload);
      await tester.pumpAndSettle();
      await tester.tap(find.byKey(const Key('doc-pdf')));
      await tester.pumpAndSettle();
      expect(find.text('fitness.pdf'), findsOneWidget);
      await tester.tap(find.byKey(const Key('doc-send')));
      await tester.pumpAndSettle();
      expect(find.textContaining('Medical Fitness Certificate sent to'), findsOneWidget);
      expect(find.text('Sent'), findsOneWidget);
      expect(find.text('fitness.pdf'), findsOneWidget);
    });

    testWidgets('More no longer lists Documents or Behaviour', (tester) async {
      await pumpApp(tester, location: RoutePaths.more);
      expect(find.text('Requested by teachers'), findsNothing);
      expect(find.text('Merits & notes'), findsNothing);
    });
  });
}
