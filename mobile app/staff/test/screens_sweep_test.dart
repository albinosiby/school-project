import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'helpers/test_app.dart';

/// Opens every screen of both roles on the demo backend; any exception other than a test-font overflow fails.
void main() {
  const office = ['/home', '/attendance', '/leave', '/profile', '/leave/apply', '/notices', '/notices/ntc_5', '/notifications', '/tasks', '/tasks/tsk_demo_1', '/tasks/tsk_demo_3'];
  const helper = [
    '/home', '/bus', '/students', '/students/stops', '/profile', '/attendance', '/leave', '/leave/apply', '/notices', '/notices/ntc_1',
    '/notifications', '/tasks', '/tasks/tsk_demo_4', '/bus/trips/2026-12-02_bus_01_pickup', '/bus/trips/2026-12-02_bus_01_pickup/checklist', '/bus/trips/2026-11-30_bus_01_drop',
  ];
  for (final (uid, routes) in [('uid_meera', office), ('uid_sunita', helper)]) {
    for (final r in routes) {
      testWidgets('$uid $r renders', (tester) async {
        await setUpDemoApp(signedInUid: uid);
        await pumpApp(tester, location: r);
        expect(tester.takeException(), isNull);
        expect(find.text('Page not found'), findsNothing);
        expect(find.textContaining('Something went wrong'), findsNothing);
      });
    }
  }

  testWidgets('office: correction request from the Attendance tab', (tester) async {
    final app = await setUpDemoApp(signedInUid: 'uid_meera');
    await pumpApp(tester, location: '/attendance');
    await tester.tap(find.text('New request'));
    await tester.pumpAndSettle();
    await tester.enterText(find.descendant(of: find.byKey(const Key('reg_time')), matching: find.byType(TextFormField)), '08:02');
    await tester.enterText(find.descendant(of: find.byKey(const Key('reg_reason')), matching: find.byType(TextFormField)), 'Gate biometric was down');
    await tester.tap(find.byKey(const Key('reg_submit')));
    await tester.pumpAndSettle();
    final mine = app.store.regularizations.values.where((r) => r['reason'] == 'Gate biometric was down').single;
    expect(mine['status'], 'Pending');
    expect(mine['time'], '08:02');
    expect(mine['date'], '2026-12-02');
  });
}
