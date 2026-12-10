import 'package:equatable/equatable.dart';

/// A row of `cal_year`: an exam paper of the teacher's classes, a term / exam / holiday of the academic calendar, a
/// school event, or a weekly-off line (with its rule). Dates are `yyyy-MM-dd`, times `HH:mm`.
class YearRow extends Equatable {
  const YearRow({required this.id, required this.kind, this.name = '', this.note = '', this.start = '', this.end = '', this.date = '', this.subject = '', this.exam = '', this.cls = '', this.status = '', this.line = '', this.rule = const {}});
  final String id, kind, name, note, start, end, date, subject, exam, cls, status, line;

  /// Weekly-off rule of an `off` row: {weekday "0" (Sunday) … "6": "all" | [weeks of the month 1…5]}.
  final Map<String, dynamic> rule;

  factory YearRow.fromJson(Map<String, dynamic> j) {
    String s(String k) => '${j[k] ?? ''}';
    return YearRow(id: s('id'), kind: s('kind'), name: s('name'), note: s('note'), start: s('start'), end: s('end'), date: s('date'), subject: s('subject'), exam: s('exam'), cls: s('cls'), status: s('status'), line: s('line'), rule: j['rule'] is Map ? Map<String, dynamic>.from(j['rule'] as Map) : const {});
  }

  bool get isPaper => kind == 'paper';
  bool get isOff => kind == 'off';
  bool get isEntry => kind == 'term' || kind == 'exam' || kind == 'holiday' || kind == 'event';
  bool get called => status == 'Postponed' || status == 'Cancelled';

  /// First day of an entry, or the day of a paper.
  String get day => isPaper ? date : start;

  /// Last day of an entry (its first day when it has one day).
  String get lastDay => isPaper ? date : (end.isEmpty ? start : end);
  int get days => DateTime.parse(lastDay).difference(DateTime.parse(day)).inDays + 1;

  /// Does this row fall on [iso]? A paper on its day, an entry from its first to its last day, an off row by its rule.
  bool on(String iso) {
    if (isOff) return offOn(rule, DateTime.parse(iso));
    return day.isNotEmpty && day.compareTo(iso) <= 0 && iso.compareTo(lastDay) <= 0;
  }

  @override
  List<Object?> get props => [id, kind, name, note, start, end, date, subject, exam, cls, status, line, rule];
}

/// Is [d] a weekly off day under [rule] ({weekday "0" (Sunday) … "6": "all" | [weeks of the month]})? The 2nd Saturday
/// is the second Saturday of the month, so days 8–14.
bool offOn(Map<String, dynamic> rule, DateTime d) {
  final v = rule['${d.weekday % 7}'];
  if (v == 'all') return true;
  return v is List && v.any((w) => w is num && w.toInt() == (d.day - 1) ~/ 7 + 1);
}
