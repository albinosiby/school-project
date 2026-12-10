import 'package:equatable/equatable.dart';

/// The child's mark in one graded assignment (`par_assignments/{studentId}__{assignmentId}`,
/// functions/assignmentPlan.js). Graded assignments are planned by the school per subject; homework is separate.
class AssignmentMark extends Equatable {
  const AssignmentMark({required this.id, required this.subject, required this.periodId, required this.periodName, required this.number, required this.maxMarks, required this.marks, this.title = '', this.date});
  final String id, subject, periodId, periodName, title;
  final int number, maxMarks, marks;
  final DateTime? date;

  factory AssignmentMark.fromJson(String id, Map<String, dynamic> j) => AssignmentMark(
    id: id, subject: '${j['subject'] ?? ''}', periodId: '${j['periodId'] ?? ''}', periodName: '${j['periodName'] ?? ''}', title: '${j['title'] ?? ''}'.trim(),
    number: (j['number'] as num?)?.toInt() ?? 0, maxMarks: (j['maxMarks'] as num?)?.toInt() ?? 0, marks: (j['marks'] as num?)?.toInt() ?? 0,
    date: DateTime.tryParse('${j['date'] ?? ''}'),
  );

  int get percent => maxMarks <= 0 ? 0 : (marks / maxMarks * 100).round();

  @override
  List<Object?> get props => [id, subject, periodId, periodName, number, maxMarks, marks, title, date];
}

/// A subject's assignments with their total.
class SubjectAssignments extends Equatable {
  const SubjectAssignments(this.subject, this.items);
  final String subject;

  /// By term, then number.
  final List<AssignmentMark> items;

  int get scored => items.fold(0, (a, m) => a + m.marks);
  int get outOf => items.fold(0, (a, m) => a + m.maxMarks);
  int get percent => outOf <= 0 ? 0 : (scored / outOf * 100).round();

  @override
  List<Object?> get props => [subject, items];
}

/// Marks grouped by subject (A to Z), each by term and number.
List<SubjectAssignments> bySubject(List<AssignmentMark> marks) {
  final groups = <String, List<AssignmentMark>>{};
  for (final m in marks) {
    (groups[m.subject] ??= []).add(m);
  }
  final names = groups.keys.toList()..sort();
  return [
    for (final n in names)
      SubjectAssignments(n, groups[n]!..sort((a, b) {
        final c = a.periodName.compareTo(b.periodName);
        return c != 0 ? c : a.number.compareTo(b.number);
      })),
  ];
}
