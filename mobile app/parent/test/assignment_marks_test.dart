import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/assignments/models/assignment_models.dart';
import 'package:parent_app/modules/assignments/repositories/firebase_assignment_repository.dart';
import 'package:parent_app/utils/services/firebase/parent_session.dart';
import 'helpers/pump_app.dart';

/// `par_assignments/{studentId}__{assignmentId}` as functions/assignmentPlan.js writes it.
Map<String, dynamic> copy(String studentId, String subject, int number, int marks, {int max = 20, String title = '', String period = 'Term 1'}) => {
  'studentId': studentId, 'classId': 'cls_8A', 'subject': subject, 'periodId': 't1', 'periodName': period, 'number': number, 'maxMarks': max, 'title': title, 'date': '2026-07-01', 'marks': marks,
};

void main() {
  test('marks group by subject with totals, by term and number', () {
    final groups = bySubject([
      AssignmentMark.fromJson('b', copy('s', 'Maths', 2, 10)),
      AssignmentMark.fromJson('a', copy('s', 'Maths', 1, 20, title: ' Fractions ')),
      AssignmentMark.fromJson('c', copy('s', 'English', 1, 9, max: 10)),
    ]);
    expect(groups.map((g) => g.subject), ['English', 'Maths']);
    expect(groups[1].items.map((m) => m.number), [1, 2]);
    expect([groups[1].scored, groups[1].outOf, groups[1].percent], [30, 40, 75]);
    expect(groups[1].items.first.title, 'Fractions');
    expect(groups[0].items.single.percent, 90);
  });

  test('firebase repository reads only the child\'s copies', () async {
    const sid = 'sch_1', uid = 'par_1', child = 'stu_101';
    final db = FakeFirebaseFirestore();
    final session = ParentSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid)));
    await db.doc('users/$uid').set({'schoolId': sid, 'role': 'parent', 'studentIds': [child], 'classIds': ['cls_8A']});
    await db.doc('schools/$sid/students/$child').set({'name': 'Aarav', 'classId': 'cls_8A'});
    await session.load();
    await db.doc('schools/$sid/par_assignments/${child}__cls_8A__maths__t1__1').set(copy(child, 'Maths', 1, 15));
    await db.doc('schools/$sid/par_assignments/other__cls_8A__maths__t1__1').set(copy('other', 'Maths', 1, 3));
    final groups = await FirebaseAssignmentRepository(session).watchAssignments(child).first;
    expect(groups.single.items.single.marks, 15);
  });

  testWidgets('Assignment marks screen: overall, then each subject\'s assignments', (t) async {
    await setUpTestApp(signedIn: true);
    await pumpApp(t, location: '/more/assignments');
    expect(find.text('Assignment marks'), findsOneWidget);
    expect(find.byKey(const Key('assignment-average')), findsOneWidget);
    expect(find.text('40 of 50 marks'), findsOneWidget);
    expect(find.text('Mathematics'), findsOneWidget);
    expect(find.text('Assignment 1 · Linear equations worksheet'), findsOneWidget);
    expect(find.text('17 / 20'), findsOneWidget);
    expect(find.text('31/40 · 78%'), findsOneWidget);
  });
}
