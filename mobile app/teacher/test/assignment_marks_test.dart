// Graded assignments planned by the school (`asg_slots`): the adapter and the marks screens.
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:teacher_app/config/routes/modules/engage_routes.dart';
import 'package:teacher_app/utils/services/data_store.dart';
import 'package:teacher_app/utils/services/firebase/store_adapters.dart';
import 'helpers/pump_app.dart';

final ctx = AdapterContext(schoolId: 's1', staffId: 'stf_025', authUid: 'uid1', clock: () => DateTime(2026, 7, 16, 9));

void main() {
  group('AssignmentSlotsAdapter', () {
    final Remote remote = {
      'assignments': [
        {'id': 'a1', 'teacherId': 'stf_025', 'classId': 'cls_8A', 'subject': 'Maths'},
        {'id': 'a2', 'teacherId': 'stf_025', 'classId': 'cls_8A', 'subject': 'Art'}, // no assignments planned
        {'id': 'a3', 'teacherId': 'stf_099', 'classId': 'cls_8A', 'subject': 'English'}, // another teacher
      ],
      'school': [
        {
          'id': 'assignment_plan',
          'classes': {
            'cls_8A': {
              'periods': [{'id': 't1', 'name': 'Term 1'}, {'id': 't2', 'name': 'Term 2'}],
              'subjects': {'Maths': {'count': 3, 'maxMarks': 20}, 'English': {'count': 2, 'maxMarks': 10}},
            },
          },
        },
      ],
      'exm_assignments': [
        {'id': 'cls_8A__maths__t1__2', 'classId': 'cls_8A', 'subject': 'Maths', 'periodId': 't1', 'number': 2, 'maxMarks': 20, 'title': 'Fractions', 'date': '2026-07-01', 'marks': {'s1': 15, 's2': 5}},
      ],
    };
    const adapter = AssignmentSlotsAdapter();
    final rows = adapter.build(ctx, remote);

    test('lists the numbered assignments of the subjects I teach, with saved marks', () {
      expect([for (final r in rows) '${r['subject']} ${r['periodName']} ${r['number']}/${r['of']}'], [
        'Maths Term 1 1/3', 'Maths Term 1 2/3', 'Maths Term 1 3/3', 'Maths Term 2 1/3', 'Maths Term 2 2/3', 'Maths Term 2 3/3',
      ]);
      final saved = rows.firstWhere((r) => r['id'] == 'cls_8A__maths__t1__2');
      expect(saved, allOf(containsPair('title', 'Fractions'), containsPair('marks', {'s1': 15, 's2': 5}), containsPair('maxMarks', 20), containsPair('cls', '8-A')));
      expect(rows.first['marks'], isEmpty);
      expect(AssignmentSlotsAdapter.docId('cls_8A', 'Social Science', 'year', 1), 'cls_8A__social_science__year__1');
    });

    test('saving writes the whole assignment with only valid marks; reads follow my classes', () {
      final w = adapter.write(ctx, remote, {...rows[2], 'title': ' Decimals ', 'date': '2026-07-10', 'marks': {'s1': 20, 's2': 21, 's3': -1, 's4': 0}}).single;
      expect(w.collection, 'exm_assignments');
      expect(w.id, 'cls_8A__maths__t1__3');
      expect(w.data, {
        'classId': 'cls_8A', 'grade': '8', 'subject': 'Maths', 'periodId': 't1', 'periodName': 'Term 1', 'number': 3, 'maxMarks': 20, 'title': 'Decimals', 'date': '2026-07-10',
        'marks': {'s1': 20, 's4': 0}, 'teacherId': 'stf_025', 'updatedAt': '2026-07-16T09:00:00.000', 'updatedBy': 'uid1',
      });
      final q = adapter.queries(ctx, remote).where((q) => q.collection == 'exm_assignments').single;
      expect([q.inField, q.inValues], ['classId', ['cls_8A']]);
    });
  });

  testWidgets('Assignment Marks: open a slot, refuse marks above the maximum, save', (t) async {
    final db = await setUpTestApp();
    final orig = FlutterError.onError;
    FlutterError.onError = (d) => d.exceptionAsString().contains('overflowed') ? null : orig?.call(d);
    addTearDown(() => FlutterError.onError = orig);
    await pumpScreen(t, location: '/assignment-marks', routes: engageRoutes);
    expect(find.text('9-A · Mathematics'), findsOneWidget);
    expect(find.text('1 of 6 marked'), findsOneWidget);
    expect(find.textContaining('Homework is separate'), findsOneWidget);
    await t.tap(find.byKey(const ValueKey('slot-cls_9A__mathematics__t1__2')));
    await t.pumpAndSettle();
    expect(find.text('Assignment 2 of 3'), findsOneWidget);
    expect(find.text('Marks out of 20'), findsOneWidget);
    final first = db.list('students').firstWhere((s) => s['classId'] == 'cls_9A');
    await t.enterText(find.byKey(ValueKey('mark-${first['id']}')), '25');
    await t.pump();
    expect(find.text('Marks must be whole numbers from 0 to 20'), findsOneWidget);
    await t.enterText(find.byKey(ValueKey('mark-${first['id']}')), '18');
    await t.pump();
    expect(find.text('Marks must be whole numbers from 0 to 20'), findsNothing);
    await t.tap(find.textContaining('Save marks (1 of'));
    await t.pumpAndSettle();
    expect(db.byId('asg_slots', 'cls_9A__mathematics__t1__2')!['marks'], {first['id']: 18});
    expect(find.text('2 of 6 marked'), findsOneWidget);
  });
}
