import 'dart:convert';

class SchoolSlot {
  const SchoolSlot({
    required this.id,
    required this.label,
    required this.start,
    required this.end,
    this.isBreak = false,
    this.isGap = false,
  });
  final String id, label, start, end;
  final bool isBreak, isGap;
  int get startMinute => minutes(start);
  int get endMinute => minutes(end);
  static int minutes(String value) {
    final parts = value.split(':');
    return (int.tryParse(parts.first) ?? 0) * 60 + (parts.length > 1 ? int.tryParse(parts[1]) ?? 0 : 0);
  }
}

class SchoolTerm {
  const SchoolTerm(this.name, this.start, this.end);
  final String name;
  final DateTime start, end;
}

/// Only the allowlisted school/mobile projection is accepted here.
class SchoolPolicy {
  const SchoolPolicy({
    this.academicYear = '',
    this.minimumAttendance = 75,
    this.minimumAttendanceByGrade = const {},
    this.rangeStart,
    this.rangeEnd,
    this.workingDays = const [1, 2, 3, 4, 5, 6],
    this.utcOffsetMinutes = 330,
    this.slots = const [],
    this.version = '',
    this.terms = const [],
  });
  final String academicYear, version;
  /// School-wide default minimum attendance %, used for grades without their own value.
  final double minimumAttendance;

  /// Per-grade minimum attendance %, keyed by the bare grade (`"10"`, `"LKG"`).
  final Map<String, double> minimumAttendanceByGrade;
  final DateTime? rangeStart, rangeEnd;
  final List<int> workingDays;
  final int utcOffsetMinutes;
  final List<SchoolSlot> slots;
  final List<SchoolTerm> terms;
  factory SchoolPolicy.fromJson(Map<String, dynamic> value) {
    final range = value['academicRange'] is Map ? value['academicRange'] as Map : const {};
    var period = 0, pause = 0;
    final slots = <SchoolSlot>[];
    for (final row in (value['schedule'] as List?) ?? const []) {
      if (row is! Map ||
          !RegExp(r'^([01]\d|2[0-3]):[0-5]\d$').hasMatch('${row['start']}') ||
          !RegExp(r'^([01]\d|2[0-3]):[0-5]\d$').hasMatch('${row['end']}'))
        continue;
      final rest = row['isBreak'] == true || row['isGap'] == true;
      slots.add(
        SchoolSlot(
          id: rest ? 'BREAK${++pause}' : 'P${++period}',
          label: '${row['label'] ?? ''}',
          start: '${row['start']}',
          end: '${row['end']}',
          isBreak: row['isBreak'] == true,
          isGap: row['isGap'] == true,
        ),
      );
    }
    double? percent(Object? raw) {
      final v = raw is num ? raw.toDouble() : null;
      return v != null && v.isFinite && v >= 0 && v <= 100 ? v : null;
    }

    final byGrade = <String, double>{};
    final rawByGrade = value['minimumAttendanceByGrade'];
    if (rawByGrade is Map) {
      for (final e in rawByGrade.entries) {
        final grade = normalizeGrade('${e.key}');
        final v = percent(e.value);
        if (grade.isNotEmpty && v != null) byGrade[grade] = v;
      }
    }
    return SchoolPolicy(
      academicYear: '${value['academicYear'] ?? ''}',
      minimumAttendance: percent(value['minimumAttendance']) ?? 75,
      minimumAttendanceByGrade: Map.unmodifiable(byGrade),
      rangeStart: DateTime.tryParse('${range['start'] ?? ''}'),
      rangeEnd: DateTime.tryParse('${range['end'] ?? ''}'),
      workingDays: value['workingDays'] is List
          ? List<int>.unmodifiable((value['workingDays'] as List).whereType<int>().where((d) => d >= 1 && d <= 7))
          : const [1, 2, 3, 4, 5, 6],
      utcOffsetMinutes: (value['utcOffsetMinutes'] as num?)?.toInt() ?? 330,
      slots: List.unmodifiable(slots),
      terms: [
        for (final row in value['terms'] as List? ?? const [])
          if (row is Map && DateTime.tryParse('${row['start']}') != null && DateTime.tryParse('${row['end']}') != null)
            SchoolTerm('${row['name'] ?? row['id'] ?? 'Term'}', DateTime.parse('${row['start']}'), DateTime.parse('${row['end']}')),
      ],
      // NaN / Infinity (valid in Firestore) are not JSON; encode them as text so parsing never throws.
      version: jsonEncode(value, toEncodable: (o) => '$o'),
    );
  }
  bool includes(DateTime date, {DateTime? admissionDate}) {
    final day = DateTime(date.year, date.month, date.day);
    return (rangeStart == null || !day.isBefore(rangeStart!)) &&
        (rangeEnd == null || !day.isAfter(rangeEnd!)) &&
        (admissionDate == null || !day.isBefore(admissionDate));
  }

  DateTime schoolTime([DateTime? now]) => (now ?? DateTime.now()).toUtc().add(Duration(minutes: utcOffsetMinutes));
  String termWeekLabel(DateTime date) {
    final day = DateTime.utc(date.year, date.month, date.day);
    for (final term in terms) {
      final start = DateTime.utc(term.start.year, term.start.month, term.start.day);
      final end = DateTime.utc(term.end.year, term.end.month, term.end.day);
      if (!day.isBefore(start) && !day.isAfter(end)) {
        final monday = start.subtract(Duration(days: start.weekday - 1));
        return '${term.name} · Week ${day.difference(monday).inDays ~/ 7 + 1}';
      }
    }
    return academicYear.isEmpty ? 'Academic calendar' : 'AY $academicYear';
  }

  /// Bare grade as stored in `classes.grade` / `students.grade`: trimmed, without a leading "Grade ".
  static String normalizeGrade(String? grade) =>
      (grade ?? '').trim().replaceFirst(RegExp(r'^grade\s+', caseSensitive: false), '').trim();

  /// Minimum attendance % for [grade]; the school default when the grade has no value of its own.
  double minimumAttendanceFor(String? grade) => minimumAttendanceByGrade[normalizeGrade(grade)] ?? minimumAttendance;

  /// School default threshold as display text (`75`, `82.5`).
  String get thresholdLabel => _label(minimumAttendance);

  /// [minimumAttendanceFor] as display text.
  String thresholdLabelFor(String? grade) => _label(minimumAttendanceFor(grade));

  static String _label(double v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();
}

/// Compatibility bridge for the teacher app's existing synchronous timetable helpers.
/// Updated by the school adapter; cleared with the authenticated data store.
class SchoolPolicyRuntime {
  static SchoolPolicy current = const SchoolPolicy();
  static void clear() => current = const SchoolPolicy();
}
