import 'package:equatable/equatable.dart';

DateTime? _day(Object? v) => RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch('${v ?? ''}') ? DateTime.parse('$v') : null;
int? _minute(Object? v) {
  final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch('${v ?? ''}');
  return m == null ? null : int.parse(m[1]!) * 60 + int.parse(m[2]!);
}

enum CalendarKind { term, exam, holiday }

/// A term, an exam or a holiday of the academic year: a name over a run of days.
class CalendarEntry extends Equatable {
  const CalendarEntry({required this.kind, required this.name, required this.start, required this.end, this.note = ''});
  final CalendarKind kind;
  final String name;

  /// Extra line: the term an exam belongs to.
  final String note;
  final DateTime start, end;

  static CalendarEntry? fromJson(CalendarKind kind, Object? json) {
    if (json is! Map) return null;
    final start = _day(json['start']);
    if (start == null || '${json['name'] ?? ''}'.trim().isEmpty) return null;
    final end = _day(json['end']);
    return CalendarEntry(kind: kind, name: '${json['name']}'.trim(), note: '${json['termName'] ?? ''}', start: start, end: end == null || end.isBefore(start) ? start : end);
  }

  int get days => end.difference(start).inDays + 1;
  bool covers(DateTime day) => !day.isBefore(start) && !day.isAfter(end);

  @override
  List<Object?> get props => [kind, name, note, start, end];
}

/// The academic calendar of one child's grade (`school/calendar`, functions/mobileCalendar.js): the terms and exams
/// of the grade's hierarchy, the holidays of the school and of the hierarchy, and the weekly off days.
class SchoolCalendar extends Equatable {
  const SchoolCalendar({this.terms = const [], this.exams = const [], this.holidays = const [], this.weeklyOff = const {0: null}});
  final List<CalendarEntry> terms, exams, holidays;

  /// Weekday (0 Sunday … 6 Saturday) -> null when off every week, else the weeks of the month it is off (1–5).
  final Map<int, List<int>?> weeklyOff;

  static Map<int, List<int>?>? _off(Object? json) {
    if (json is! Map) return null;
    final out = <int, List<int>?>{};
    json.forEach((key, rule) {
      final day = int.tryParse('$key');
      if (day == null || day < 0 || day > 6) return;
      if (rule == 'all') out[day] = null;
      if (rule is List && rule.isNotEmpty) out[day] = [for (final w in rule) if (w is num) w.toInt()];
    });
    return out;
  }

  /// The calendar for [grade]: its hierarchy's terms, exams, holidays and working days over the school's.
  factory SchoolCalendar.fromJson(Map<String, dynamic> json, String grade) {
    List<CalendarEntry> list(CalendarKind kind, Object? rows) => [
      for (final row in rows is List ? rows : const []) ?CalendarEntry.fromJson(kind, row),
    ];
    Map? own;
    for (final h in json['hierarchies'] is List ? json['hierarchies'] as List : const []) {
      if (h is Map && h['grades'] is List && (h['grades'] as List).any((g) => '$g'.trim() == grade.trim())) own = h;
    }
    return SchoolCalendar(
      terms: list(CalendarKind.term, own?['terms']),
      exams: list(CalendarKind.exam, own?['exams']),
      holidays: [...list(CalendarKind.holiday, json['holidays']), ...list(CalendarKind.holiday, own?['holidays'])]..sort((a, b) => a.start.compareTo(b.start)),
      weeklyOff: _off(own?['weeklyOff']) ?? _off(json['weeklyOff']) ?? const {0: null},
    );
  }

  bool get isEmpty => terms.isEmpty && exams.isEmpty && holidays.isEmpty;

  /// Off every week, or on this week of the month (the 2nd Saturday is the second Saturday of the month).
  bool isWeeklyOff(DateTime day) {
    final key = day.weekday % 7;
    if (!weeklyOff.containsKey(key)) return false;
    final weeks = weeklyOff[key];
    return weeks == null || weeks.contains((day.day - 1) ~/ 7 + 1);
  }

  CalendarEntry? holidayOn(DateTime day) => holidays.where((h) => h.covers(day)).firstOrNull;
  bool isOff(DateTime day) => isWeeklyOff(day) || holidayOn(day) != null;
  CalendarEntry? termOn(DateTime day) => terms.where((t) => t.covers(day)).firstOrNull;

  /// "Sunday off · 2nd & 4th Saturday off"
  String get offLine {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const nth = ['1st', '2nd', '3rd', '4th', '5th'];
    final keys = weeklyOff.keys.toList()..sort((a, b) => ((a + 6) % 7).compareTo((b + 6) % 7));
    return [
      for (final k in keys)
        weeklyOff[k] == null ? '${names[k]} off' : '${[for (final w in weeklyOff[k]!) if (w >= 1 && w <= 5) nth[w - 1]].join(' & ')} ${names[k]} off',
    ].join(' · ');
  }

  /// Every entry, by first day.
  List<CalendarEntry> get all => [...terms, ...exams, ...holidays]..sort((a, b) {
    final c = a.start.compareTo(b.start);
    return c != 0 ? c : a.kind.index.compareTo(b.kind.index);
  });

  @override
  List<Object?> get props => [terms, exams, holidays, weeklyOff];
}

/// One paper of the child's class in an exam timetable.
class ExamPaper extends Equatable {
  const ExamPaper({required this.id, required this.subject, required this.date, this.startMinute, this.endMinute, this.status = 'Scheduled'});
  final String id, subject, status;
  final DateTime date;
  final int? startMinute, endMinute;

  static ExamPaper? fromJson(Object? json) {
    if (json is! Map) return null;
    final date = _day(json['date']);
    if (date == null) return null;
    return ExamPaper(
      id: '${json['paperId'] ?? ''}', subject: '${json['subject'] ?? ''}', date: date, startMinute: _minute(json['start']), endMinute: _minute(json['end']),
      status: '${json['status'] ?? 'Scheduled'}',
    );
  }

  bool get called => status == 'Postponed' || status == 'Cancelled';

  /// When the paper is over (its end time, else the end of the day).
  DateTime get endsAt => date.add(Duration(minutes: endMinute ?? startMinute ?? 24 * 60 - 1));

  @override
  List<Object?> get props => [id, subject, date, startMinute, endMinute, status];
}

/// A published exam's timetable for the child's class (`par_exam_timetables/{cycleId}__{classId}`).
class ExamTimetable extends Equatable {
  const ExamTimetable({required this.id, required this.title, required this.papers, this.instructions = ''});
  final String id, title, instructions;
  final List<ExamPaper> papers;

  factory ExamTimetable.fromJson(Map<String, dynamic> json) => ExamTimetable(
    id: '${json['cycleId'] ?? ''}',
    title: '${json['title'] ?? 'Exam'}',
    instructions: '${json['instructions'] ?? ''}'.trim(),
    papers: [for (final p in json['papers'] is List ? json['papers'] as List : const []) ?ExamPaper.fromJson(p)]..sort((a, b) {
      final c = a.date.compareTo(b.date);
      return c != 0 ? c : (a.startMinute ?? 0).compareTo(b.startMinute ?? 0);
    }),
  );

  DateTime? get first => papers.firstOrNull?.date;
  DateTime? get last => papers.lastOrNull?.date;
  bool overAt(DateTime now) => papers.every((p) => p.called || !p.endsAt.isAfter(now));

  @override
  List<Object?> get props => [id, title, instructions, papers];
}

/// What the calendar and exam timetable screens show for the selected child.
class SchoolYear extends Equatable {
  const SchoolYear({this.calendar = const SchoolCalendar(), this.exams = const []});
  final SchoolCalendar calendar;

  /// Exams still to finish first (soonest first), then finished ones (latest first).
  final List<ExamTimetable> exams;

  /// The next paper still to be written at [now], with its exam.
  (ExamTimetable, ExamPaper)? nextPaper(DateTime now) {
    (ExamTimetable, ExamPaper)? best;
    for (final e in exams) {
      for (final p in e.papers) {
        if (p.called || !p.endsAt.isAfter(now)) continue;
        if (best == null || p.date.add(Duration(minutes: p.startMinute ?? 0)).isBefore(best.$2.date.add(Duration(minutes: best.$2.startMinute ?? 0)))) best = (e, p);
      }
    }
    return best;
  }

  @override
  List<Object?> get props => [calendar, exams];
}

/// Running and coming exams by first paper, then finished ones newest first.
List<ExamTimetable> sortExams(List<ExamTimetable> list, DateTime now) {
  final live = [for (final e in list) if (e.papers.isNotEmpty && !e.overAt(now)) e]..sort((a, b) => a.first!.compareTo(b.first!));
  final done = [for (final e in list) if (e.papers.isNotEmpty && e.overAt(now)) e]..sort((a, b) => b.last!.compareTo(a.last!));
  return [...live, ...done];
}
