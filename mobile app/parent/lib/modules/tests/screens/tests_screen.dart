import 'package:flutter/material.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../models/test_models.dart';
import 'tests_view.dart';

/// Status pill of a test for [now].
(String, Tone) testPill(ChildTest t, DateTime now) => switch (t.phaseAt(now)) {
      TestPhase.open => ('Live now', Tone.danger),
      TestPhase.timeUp => ('Time is up', Tone.warning),
      TestPhase.submitted => ('Submitted', Tone.success),
      TestPhase.ended => (t.score != null ? 'Result: ${t.score!.score}/${t.score!.total}' : (t.submitted ? 'Ended' : 'Missed'), t.score != null ? Tone.success : Tone.neutral),
      TestPhase.upcoming => (t.status == 'live' ? 'Starting soon' : 'Upcoming', Tone.brand),
    };

/// "Thu 27 Nov · 09:30 · 30 mins"
String testWhenLine(ChildTest t) {
  final d = DateTime.tryParse(t.date);
  final day = d == null ? '' : fmtDate(d);
  return [day, t.time, '${t.duration} mins'].where((s) => s.isNotEmpty).join(' · ');
}

/// More > Online tests: the child's tests grouped Live now / Upcoming / Done; a live one can be taken inside its
/// window. The same list is the Tests section of the Academics tab.
class TestsScreen extends StatelessWidget {
  const TestsScreen({super.key});

  @override
  Widget build(BuildContext context) => ParentPageScaffold(
        title: 'Online tests',
        fallbackRoute: RoutePaths.more,
        body: const Column(children: [
          ChildSwitcher(),
          Expanded(child: TestsView(dockPadding: false)),
        ]),
      );
}
