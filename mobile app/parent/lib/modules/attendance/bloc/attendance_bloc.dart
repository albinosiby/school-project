import 'dart:async';
import '../../../core/bloc/child_data_bloc.dart';
import '../../timetable/models/timetable_models.dart';
import '../../timetable/repositories/timetable_repository_interface.dart';
import '../models/attendance_models.dart';
import '../repositories/attendance_repository_interface.dart';

export 'attendance_events.dart';
export 'attendance_states.dart';

/// The child's attendance with the timetable's periods per weekday (the calendar draws one dot per period).
/// Attendance shows as soon as it arrives; the timetable is added when (and if) it loads.
class AttendanceBloc extends ChildDataBloc<AttendanceData> {
  AttendanceBloc(IAttendanceRepository repo, [ITimetableRepository? timetable])
    : super(
        (id) => timetable == null
            ? repo.watchAttendance(id)
            : withTimetable(repo.watchAttendance(id), timetable.watchWeek(id)),
      );

  /// Teaching periods (no breaks) per weekday, numbered by the timetable or by their order in the day.
  static Map<int, List<PeriodSlot>> planOf(TimetableWeek week) => {
    for (final day in week.days)
      day: [
        for (final (i, p) in week.forDay(day).where((p) => !p.isBreak).indexed)
          PeriodSlot(p.number ?? i + 1, p.subject),
      ],
  };

  static Stream<AttendanceData> withTimetable(
    Stream<AttendanceData> attendance,
    Stream<TimetableWeek> week,
  ) {
    late final StreamController<AttendanceData> out;
    AttendanceData? data;
    Map<int, List<PeriodSlot>> plan = const {};
    final subs = <StreamSubscription<Object?>>[];
    var open = 2; // the output closes once both inputs are done
    void emit() {
      if (data != null && !out.isClosed) out.add(data!.withPlan(plan));
    }

    void done() {
      if (--open == 0 && !out.isClosed) out.close();
    }

    out = StreamController<AttendanceData>(
      onListen: () {
        subs
          ..add(
            attendance.listen(
              (d) {
                data = d;
                emit();
              },
              onError: out.addError,
              onDone: done,
            ),
          )
          ..add(
            week.listen((w) {
              plan = planOf(w);
              emit();
            }, onError: (_) {}, onDone: done),
          ); // no timetable: the calendar falls back to one dot per day
      },
      onCancel: () async {
        for (final s in subs) {
          await s.cancel();
        }
      },
    );
    return out.stream;
  }
}
