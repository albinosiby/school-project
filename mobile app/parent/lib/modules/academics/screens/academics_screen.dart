import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../attendance/screens/attendance_view.dart';
import '../../family/screens/widgets/parent_tab_header.dart';
import '../../homework/screens/homework_list.dart';
import '../../marks/screens/marks_list.dart';
import '../../resources/screens/resources_list.dart';
import '../../tests/screens/tests_view.dart';
import '../../timetable/screens/timetable_view.dart';
import 'widgets/academic_sections_bar.dart';

/// The sections of the Academics tab, in dock order. `?section=` uses the lower-case names.
enum AcademicSection { attendance, homework, marks, timetable, tests, resources }

extension AcademicSectionX on AcademicSection {
  String get label => switch (this) {
    AcademicSection.attendance => 'Attendance',
    AcademicSection.homework => 'Homework',
    AcademicSection.marks => 'Marks',
    AcademicSection.timetable => 'Timetable',
    AcademicSection.tests => 'Tests',
    AcademicSection.resources => 'Resources',
  };

  IconData get icon => switch (this) {
    AcademicSection.attendance => Icons.fact_check_outlined,
    AcademicSection.homework => Icons.assignment_outlined,
    AcademicSection.marks => Icons.grading_rounded,
    AcademicSection.timetable => Icons.calendar_view_day_outlined,
    AcademicSection.tests => Icons.quiz_outlined,
    AcademicSection.resources => Icons.folder_open_outlined,
  };

  static AcademicSection parse(String? q) => AcademicSection.values.firstWhere(
    (s) => s.name == q?.toLowerCase(),
    orElse: () => AcademicSection.attendance,
  );
}

/// Academics tab: attendance, homework, marks, timetable, online tests and resources behind one segmented control.
/// The selected section lives in the URL (`/academics?section=marks`) so deep links and the Home
/// shortcuts land on the right section.
class AcademicsScreen extends StatelessWidget {
  const AcademicsScreen({super.key, this.section});

  /// attendance | homework | marks | timetable | tests | resources (from the `?section=` query).
  final String? section;

  @override
  Widget build(BuildContext context) {
    final current = AcademicSectionX.parse(section);
    return ColoredBox(
      color: C.bg,
      child: Column(
        children: [
          const ParentTabHeader(title: 'Academics'),
          Container(
            width: double.infinity,
            padding: EdgeInsets.fromLTRB(S.page, 10.h, S.page, 10.h),
            decoration: const BoxDecoration(
              color: C.bg,
              border: Border(bottom: BorderSide(color: C.border)),
            ),
            child: AcademicSectionsBar(
              key: const Key('academics-sections'),
              items: [for (final s in AcademicSection.values) (s.label, s.icon)],
              value: current.label,
              onChanged: (v) {
                final next = AcademicSection.values.firstWhere((s) => s.label == v);
                if (next != current) context.go(RoutePaths.academicsSection(next.name));
              },
            ),
          ),
          Expanded(
            child: KeyedSubtree(
              key: ValueKey(current),
              child: switch (current) {
                AcademicSection.attendance => const AttendanceView(),
                AcademicSection.homework => const HomeworkList(),
                AcademicSection.marks => const MarksList(),
                AcademicSection.timetable => const TimetableView(),
                AcademicSection.tests => const TestsView(),
                AcademicSection.resources => const ResourcesList(),
              },
            ),
          ),
        ],
      ),
    );
  }
}
