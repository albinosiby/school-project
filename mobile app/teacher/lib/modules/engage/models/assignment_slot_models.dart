import 'package:equatable/equatable.dart';

/// A graded assignment a class owes in a subject ("Assignment 2 of 3 · Mathematics · 9-A · Term 1"), with the marks
/// entered so far — collection `asg_slots`. Homework is separate and never counts here.
class AssignmentSlot extends Equatable {
  const AssignmentSlot({required this.id, required this.classId, required this.cls, required this.subject, required this.periodId, required this.periodName, required this.number, required this.of, required this.maxMarks, this.title = '', this.date = '', this.marks = const {}});
  final String id, classId, cls, subject, periodId, periodName, title, date;
  final int number, of, maxMarks;

  /// studentId -> marks (students without a mark are absent from the map).
  final Map<String, int> marks;

  factory AssignmentSlot.fromJson(Map<String, dynamic> j) => AssignmentSlot(
    id: '${j['id'] ?? ''}', classId: '${j['classId'] ?? ''}', cls: '${j['cls'] ?? ''}', subject: '${j['subject'] ?? ''}', periodId: '${j['periodId'] ?? ''}', periodName: '${j['periodName'] ?? ''}',
    number: (j['number'] as num?)?.toInt() ?? 0, of: (j['of'] as num?)?.toInt() ?? 0, maxMarks: (j['maxMarks'] as num?)?.toInt() ?? 0, title: '${j['title'] ?? ''}', date: '${j['date'] ?? ''}',
    marks: {for (final e in (j['marks'] as Map? ?? const {}).entries) if (e.value is num) '${e.key}': (e.value as num).toInt()},
  );

  bool get marked => marks.isNotEmpty;

  /// Class average in percent (null when nobody is marked).
  int? get average => marks.isEmpty || maxMarks <= 0 ? null : (marks.values.fold<int>(0, (a, b) => a + b) / marks.length / maxMarks * 100).round();

  @override
  List<Object?> get props => [id, classId, cls, subject, periodId, periodName, number, of, maxMarks, title, date, marks];
}

/// What is wrong with the marks typed ("" = nothing): whole numbers from 0 to [maxMarks]; empty = not marked.
String assignmentMarksError(Iterable<String> typed, int maxMarks) {
  for (final raw in typed) {
    if (raw.trim().isEmpty) continue;
    final n = int.tryParse(raw.trim());
    if (n == null || n < 0 || n > maxMarks) return 'Marks must be whole numbers from 0 to $maxMarks';
  }
  return '';
}
