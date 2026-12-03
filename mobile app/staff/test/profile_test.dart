import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:staff_app/modules/profile/repositories/firebase_profile_repository.dart';
import 'helpers/test_app.dart';

/// Profile fills in what the office keeps in Staff & HR from the server-built `staff_self/{staffId}` card.
void main() {
  late FakeFirebaseFirestore db;
  final staffId = '${officeUserDoc['staffId']}';

  setUp(() async {
    db = FakeFirebaseFirestore();
    await schoolCol(db, 'staff').doc(staffId).set({'name': 'Meera Nair', 'designation': 'Office Staff', 'empId': '', 'phone': ''});
  });

  test('the HR card adds the employee id, phone, blood group, address and emergency contact', () async {
    await schoolCol(db, 'staff_self').doc(staffId).set({
      'version': 2, 'empId': 'EMP-0007', 'phone': '+91 77', 'bloodGroup': 'O+', 'joined': '2024-04-01',
      'addresses': {'current': {'line1': '4 Lake View', 'city': 'Kochi', 'pin': '682020'}},
      'emergency': {'name': 'Ravi', 'relationship': 'Brother', 'mobile': '+91 66'},
    });
    var asked = 0;
    final repo = FirebaseProfileRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc), buildStaffCard: () async => asked++);
    final p = await repo.watch().firstWhere((p) => p.empId.isNotEmpty);
    expect([p.empId, p.phone, p.bloodGroup, p.joined], ['EMP-0007', '+91 77', 'O+', '2024-04-01']);
    expect(p.address, '4 Lake View, Kochi, 682020');
    expect(p.emergency, 'Ravi (Brother) · +91 66');
    expect(asked, 0);
  });

  test('a missing HR card is requested from the server once; the directory record shows meanwhile', () async {
    var asked = 0;
    final repo = FirebaseProfileRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc), buildStaffCard: () async => asked++);
    final p = await repo.watch().first;
    expect(p.name, 'Meera Nair');
    expect(p.address, '');
    expect(asked, 1);
  });

  test('the office\'s photo from Staff & HR is on the profile', () async {
    await schoolCol(db, 'staff_hr_photos').doc(staffId).set({'image': 'data:image/jpeg;base64,/9j/AA=='});
    final repo = FirebaseProfileRepository(await fakeSession(db, uid: 'uid_meera', userDoc: officeUserDoc), buildStaffCard: () async {});
    final p = await repo.watch().firstWhere((p) => p.photo != null);
    expect(p.photo, 'data:image/jpeg;base64,/9j/AA==');
  });
}
