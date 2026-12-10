import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:school_sync/school_sync.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../models/calendar_models.dart';
import 'calendar_repository_interface.dart';

/// `school/calendar` (terms, exams, holidays and working days, by hierarchy) and
/// `par_exam_timetables` of the child's class (functions/mobileCalendar.js). Both follow the child's `students` doc,
/// so a promotion or a change of division shows the new class's calendar and timetables.
class FirebaseCalendarRepository implements ICalendarRepository {
  FirebaseCalendarRepository(this._session, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final ParentSession _session;
  final DateTime Function() _clock;

  @override
  Stream<SchoolYear> watchYear(String childId) => switchSchoolStream(_session.col('students').doc(childId).snapshots(), (child) {
    final classId = '${child.data()?['classId'] ?? ''}', grade = '${child.data()?['grade'] ?? ''}';
    return combineLatest<Object>([
      _session.col('school').doc('calendar').snapshots(),
      if (classId.isNotEmpty) _session.col('par_exam_timetables').where('classId', isEqualTo: classId).snapshots(),
    ]).map((all) {
      final calendar = (all[0] as DocumentSnapshot<Json>).data();
      final timetables = all.length > 1 ? (all[1] as QuerySnapshot<Json>).docs : const <QueryDocumentSnapshot<Json>>[];
      return SchoolYear(
        calendar: calendar == null ? const SchoolCalendar() : SchoolCalendar.fromJson(calendar, grade),
        exams: sortExams([for (final d in timetables) ExamTimetable.fromJson(d.data())], _clock()),
      );
    });
  });
}
