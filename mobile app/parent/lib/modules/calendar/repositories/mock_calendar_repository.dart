import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../models/calendar_models.dart';
import 'calendar_repository_interface.dart';

/// Demo year around today: two terms, an exam running this week, a finished exam and a few holidays.
class MockCalendarRepository implements ICalendarRepository {
  MockCalendarRepository(this._cache, {DateTime Function()? clock}) : _clock = clock ?? DateTime.now;
  final CacheService _cache;
  final DateTime Function() _clock;

  SchoolYear demo() {
    final now = _clock(), today = DateTime(now.year, now.month, now.day);
    DateTime d(int n) => today.add(Duration(days: n));
    CalendarEntry e(CalendarKind k, String name, int a, int b, [String note = '']) => CalendarEntry(kind: k, name: name, start: d(a), end: d(b), note: note);
    ExamPaper p(String id, String subject, int day, {String status = 'Scheduled'}) =>
        ExamPaper(id: id, subject: subject, date: d(day), startMinute: 10 * 60, endMinute: 11 * 60 + 30, status: status);
    return SchoolYear(
      calendar: SchoolCalendar(
        terms: [e(CalendarKind.term, 'Term 1', -90, 40), e(CalendarKind.term, 'Term 2', 55, 200)],
        exams: [e(CalendarKind.exam, 'Unit test 1', -40, -36, 'Term 1'), e(CalendarKind.exam, 'Mid-term exam', 0, 4, 'Term 1'), e(CalendarKind.exam, 'Annual exam', 180, 192, 'Term 2')],
        holidays: [e(CalendarKind.holiday, 'Founders\' Day', -20, -20), e(CalendarKind.holiday, 'Festival holiday', 12, 14), e(CalendarKind.holiday, 'Term break', 41, 54)],
        weeklyOff: const {0: null, 6: [2, 4]},
      ),
      exams: sortExams([
        ExamTimetable(id: 'cyc_mid', title: 'Mid-term exam', instructions: 'Bring your hall ticket. Reach 15 minutes early.', papers: [
          p('mid_eng', 'English', 0), p('mid_mat', 'Mathematics', 1), p('mid_sci', 'Science', 2, status: 'Postponed'), p('mid_soc', 'Social Science', 4),
        ]),
        ExamTimetable(id: 'cyc_ut1', title: 'Unit test 1', papers: [p('ut_eng', 'English', -40), p('ut_mat', 'Mathematics', -39)]),
      ], now),
    );
  }

  @override
  Stream<SchoolYear> watchYear(String childId) => cacheFirst(
    cache: _cache,
    key: 'school_year:$childId',
    fetch: () async {
      await MockLatency.wait();
      return demo();
    },
  );
}
