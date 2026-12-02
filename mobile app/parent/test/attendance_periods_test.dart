import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/attendance/bloc/attendance_bloc.dart';
import 'package:parent_app/modules/attendance/models/attendance_models.dart';
import 'package:parent_app/modules/attendance/repositories/firebase_attendance_repository.dart';
import 'package:parent_app/modules/timetable/models/timetable_models.dart';

void main() {
  const a = AttendanceStatus.absent, p = AttendanceStatus.present, l = AttendanceStatus.late;
  final mon = DateTime(2026, 11, 30); // a Monday
  Period period(int start, String subject, {bool isBreak = false, int? number}) => Period(
    weekday: DateTime.monday, startMinute: start, endMinute: start + 40, subject: subject, teacher: '', room: '',
    isBreak: isBreak, number: number);

  test('timetable plan: breaks skipped, periods numbered by the timetable or their order', () {
    final plan = AttendanceBloc.planOf(TimetableWeek([
      period(540, 'Maths'), period(580, 'Break', isBreak: true), period(600, 'Science'), period(640, 'English', number: 5),
    ]));
    expect(plan[DateTime.monday], const [PeriodSlot(1, 'Maths'), PeriodSlot(2, 'Science'), PeriodSlot(5, 'English')]);
  });

  test('one dot per timetable period: marks coloured, unmarked periods empty, extra marked periods appended', () {
    final data = AttendanceData(
      [AttendanceRecord(date: mon, status: a, periods: const {1: p, 2: a, 4: l, 9: p})],
      plan: const {DateTime.monday: [PeriodSlot(1, 'Maths'), PeriodSlot(2, 'Science'), PeriodSlot(3, 'Art'), PeriodSlot(4, 'English')]},
    );
    expect(data.periodsOn(mon), const [
      PeriodMark(1, 'Maths', p), PeriodMark(2, 'Science', a), PeriodMark(3, 'Art', null), PeriodMark(4, 'English', l),
      PeriodMark(9, '', p),
    ]);
  });

  test('past school day without marks: all empty; future days, holidays and days without a timetable: none', () {
    const plan = {DateTime.monday: [PeriodSlot(1, 'Maths'), PeriodSlot(2, 'Science')]};
    final data = AttendanceData(
      [AttendanceRecord(date: mon.add(const Duration(days: 7)), status: AttendanceStatus.holiday)],
      plan: plan,
    );
    expect(data.periodsOn(mon, now: DateTime(2026, 12, 1)), const [PeriodMark(1, 'Maths', null), PeriodMark(2, 'Science', null)]);
    expect(data.periodsOn(mon, now: DateTime(2026, 11, 29)), isEmpty);
    expect(data.periodsOn(mon.add(const Duration(days: 7))), isEmpty);
    expect(data.periodsOn(mon.add(const Duration(days: 1))), isEmpty); // Tuesday has no timetable
  });

  test('Firestore period marks parse codes and skip junk', () {
    expect(FirebaseAttendanceRepository.periodMarks({'1': 'P', '2': 'A', '3': 'L', '4': 'E', 'x': 'P', '6': '?'}),
      {1: p, 2: a, 3: l, 4: AttendanceStatus.leave});
    expect(FirebaseAttendanceRepository.periodMarks(null), isEmpty);
  });
}
