import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/modules/gate_pass/repositories/firebase_gate_pass_repository.dart';
import 'package:staff_app/utils/services/firebase/staff_session.dart';

void main() {
  late FakeFirebaseFirestore db;
  late StaffSession session;
  late FirebaseGatePassRepository repo;
  const sid = 'sch_1', uid = 'stf_u1', staffId = 'stf_1';

  setUp(() async {
    db = FakeFirebaseFirestore();
    final auth = MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid, email: 's@example.com'));
    session = StaffSession(db: db, auth: auth);
    await db.doc('users/$uid').set({'schoolId': sid, 'role': 'staff', 'staffId': staffId, 'staffRole': 'office_staff', 'name': 'Kiran'});
    await db.doc('schools/$sid/school/school').set({'name': 'Demo', 'gatePass': true});
    await db.doc('schools/$sid/staff/$staffId').set({'name': 'Kiran Nair', 'department': 'Admin'});
    await session.load();
    repo = FirebaseGatePassRepository(session);
  });

  test('office staff can watchEnabled and create, update, withdraw gate_passes', () async {
    expect(await repo.watchEnabled().first, isTrue);
    final created = await repo.createPass(date: '2026-12-14', time: '13:00', returnTime: '14:00', reason: 'Bank work');
    final doc = (await db.doc('schools/$sid/gate_passes/${created.id}').get()).data()!;
    expect(doc['kind'], 'staff');
    expect(doc['staffId'], staffId);
    expect(doc['teacherId'], staffId);
    expect(doc['name'], 'Kiran');
    expect(doc['status'], 'Pending');
    expect(doc.containsKey('studentId'), isFalse);
    expect(doc.containsKey('parentUid'), isFalse);

    await repo.updatePass(created, date: '2026-12-14', time: '13:30', reason: 'Post office');
    expect((await db.doc('schools/$sid/gate_passes/${created.id}').get()).data()!['reason'], 'Post office');

    await repo.withdrawPass(created.id);
    expect((await db.doc('schools/$sid/gate_passes/${created.id}').get()).exists, isFalse);
  });
}
