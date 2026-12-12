import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/gate_pass/repositories/firebase_gate_pass_repository.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';

void main() {
  late FakeFirebaseFirestore db;
  late ParentSession session;
  late FirebaseGatePassRepository repo;
  const sid = 'sch_1', uid = 'par_1', child = 'stu_1';

  setUp(() async {
    db = FakeFirebaseFirestore();
    final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid, email: 'p@example.com'));
    session = ParentSession(db: db, auth: auth);
    await db.doc('users/$uid').set({
      'schoolId': sid, 'role': 'parent', 'name': 'Rahul', 'studentIds': [child], 'classIds': ['cls_10A'], 'grns': ['G1'],
    });
    await db.doc('schools/$sid/school/school').set({'name': 'Demo', 'gatePass': true});
    await db.doc('schools/$sid/students/$child').set({
      'name': 'Aarav', 'grade': '10', 'section': 'A', 'classId': 'cls_10A', 'guardianUids': [uid],
    });
    await session.load();
    repo = FirebaseGatePassRepository(session);
  });

  test('reads school.gatePass and creates, edits, withdraws student gate_passes', () async {
    expect(await repo.watchEnabled().first, isTrue);
    final created = await repo.createPass(
      childId: child, date: '2026-12-14', time: '11:30', reason: 'Dentist appointment', pickup: 'Father', pickupPhone: '9999999999',
    );
    final doc = (await db.doc('schools/$sid/gate_passes/${created.id}').get()).data()!;
    expect(doc['kind'], 'student');
    expect(doc['studentId'], child);
    expect(doc['classId'], 'cls_10A');
    expect(doc['classLabel'], '10-A');
    expect(doc['parentUid'], uid);
    expect(doc['name'], 'Aarav');
    expect(doc['status'], 'Pending');
    expect(doc.containsKey('staffId'), isFalse);

    await repo.updatePass(created, date: '2026-12-15', time: '12:00', reason: 'Eye checkup');
    final updated = (await db.doc('schools/$sid/gate_passes/${created.id}').get()).data()!;
    expect(updated['date'], '2026-12-15');
    expect(updated['reason'], 'Eye checkup');

    await repo.withdrawPass(created.id);
    expect((await db.doc('schools/$sid/gate_passes/${created.id}').get()).exists, isFalse);
  });
}
