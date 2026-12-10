import 'package:equatable/equatable.dart';

String gradeFor(double percent) {
  if (percent >= 90) return 'A+';
  if (percent >= 80) return 'A';
  if (percent >= 70) return 'B+';
  if (percent >= 60) return 'B';
  if (percent >= 50) return 'C';
  if (percent >= 40) return 'D';
  return 'E';
}

/// One question of a paper: its number, the score (null = not attempted) and whether it counts towards the total
/// (in a section that asks for fewer answers than it has questions, only the best count).
class QuestionMark extends Equatable {
  const QuestionMark({required this.number, this.score, this.counts = true});
  final int number;
  final double? score;
  final bool counts;
  @override
  List<Object?> get props => [number, score, counts];
}

/// One section of a paper's marking scheme with what the student scored in it.
class SectionMark extends Equatable {
  const SectionMark({required this.name, required this.marksEach, required this.attempt, required this.max, required this.scored, required this.attempted, required this.questions});
  final String name;
  /// marks of each question, how many answers count, the section's out-of marks and what counted
  final double marksEach, max, scored;
  final int attempt, attempted;
  final List<QuestionMark> questions;
  @override
  List<Object?> get props => [name, marksEach, attempt, max, scored, attempted, questions];
}

/// The question-wise result of a subject (`par_results.questionWise`), for a paper that has a marking scheme.
class QuestionWise extends Equatable {
  const QuestionWise({required this.total, required this.max, required this.attempted, required this.count, required this.sections});
  final double total, max;
  /// questions attempted, of [count] on the paper
  final int attempted, count;
  final List<SectionMark> sections;

  static QuestionWise? fromJson(Object? raw) {
    if (raw is! Map || raw['sections'] is! List) return null;
    double d(Object? v) => (v as num?)?.toDouble() ?? 0;
    final sections = [
      for (final s in raw['sections'] as List)
        if (s is Map)
          SectionMark(
            name: '${s['name'] ?? ''}', marksEach: d(s['marks']), attempt: (s['attempt'] as num?)?.toInt() ?? 0, max: d(s['max']), scored: d(s['scored']),
            attempted: (s['attempted'] as num?)?.toInt() ?? 0,
            questions: [
              for (final q in s['questions'] as List? ?? const [])
                if (q is Map) QuestionMark(number: (q['n'] as num?)?.toInt() ?? 0, score: (q['score'] as num?)?.toDouble(), counts: q['counts'] == true),
            ],
          ),
    ];
    if (sections.isEmpty) return null;
    return QuestionWise(total: d(raw['total']), max: d(raw['max']), attempted: (raw['attempted'] as num?)?.toInt() ?? 0, count: (raw['count'] as num?)?.toInt() ?? 0, sections: sections);
  }

  @override
  List<Object?> get props => [total, max, attempted, count, sections];
}

class SubjectMark extends Equatable {
  const SubjectMark({
    required this.subject,
    required this.obtained,
    required this.max,
    this.recordedGrade,
    this.assessmentMode = 'marks',
    this.status = 'Present',
    this.weight = 1,
    this.incomplete = false,
    this.questionWise,
  });
  /// The question-wise breakdown, when the paper has a marking scheme and the teacher entered marks by question.
  final QuestionWise? questionWise;
  SubjectMark withQuestionWise(QuestionWise? q) => SubjectMark(subject: subject, obtained: obtained, max: max, recordedGrade: recordedGrade,
      assessmentMode: assessmentMode, status: status, weight: weight, incomplete: incomplete, questionWise: q);
  final String subject;
  final double obtained, max;
  final String? recordedGrade;
  final String assessmentMode, status;
  final double weight;
  final bool incomplete;
  bool get excluded => assessmentMode == 'grade' || status == 'Exempt';

  double get percent => max == 0 ? 0 : obtained / max * 100;
  String get grade => recordedGrade ?? gradeFor(percent);

  @override
  List<Object?> get props => [subject, obtained, max, recordedGrade, assessmentMode, status, weight, incomplete, questionWise];
}

class ExamResult extends Equatable {
  const ExamResult({
    required this.id,
    required this.name,
    required this.date,
    this.subjects = const [],
    this.remarks,
    this.rank,
    this.classSize,
    this.calculation = 'total',
    this.rounding = 'none',
    this.absentRule = 'incomplete',
    this.gradingScale = '',
    this.reportBatchId,
    this.expectedSubjects = 0,
  });
  final String id, name;
  final DateTime date;
  final List<SubjectMark> subjects;
  final String? remarks;
  final int? rank, classSize;
  final String calculation, rounding, absentRule, gradingScale;
  final String? reportBatchId;
  final int expectedSubjects;
  Iterable<SubjectMark> get numericSubjects => subjects.where((s) => !s.excluded);
  bool get complete => subjects.length >= expectedSubjects && subjects.every((s) => !s.incomplete || s.status == 'Exempt' || (s.status == 'Absent' && absentRule == 'zero'));

  /// Results not published yet (an upcoming or just-written exam).
  bool get published => subjects.isNotEmpty;
  double get obtained => numericSubjects.fold(0, (a, s) => a + s.obtained);
  double get max => numericSubjects.fold(0, (a, s) => a + s.max);
  double get percent {
    if (max == 0) return 0;
    var value = obtained / max * 100;
    if (calculation == 'average' || calculation == 'weighted') {
      final divisor = numericSubjects.fold<double>(0, (a, s) => a + (calculation == 'weighted' ? s.weight : 1));
      value = divisor == 0 ? 0 : numericSubjects.fold<double>(0, (a, s) => a + s.percent * (calculation == 'weighted' ? s.weight : 1)) / divisor;
    }
    final places = {'whole': 0, 'one-decimal': 1, 'two-decimal': 2}[rounding];
    return places == null ? value : double.parse(value.toStringAsFixed(places));
  }
  String get grade {
    if (!complete || numericSubjects.isEmpty) return '--';
    final p = percent;
    if (gradingScale == 'Percentage only') return '$p%';
    if (gradingScale == 'GPA (4 point)') return p >= 90 ? '4.0' : p >= 80 ? '3.0' : p >= 70 ? '2.0' : p >= 60 ? '1.0' : '0.0';
    if (gradingScale == '5-Point Letter Scale') return p >= 80 ? 'A' : p >= 60 ? 'B' : p >= 40 ? 'C' : p >= 33 ? 'D' : 'E';
    if (gradingScale.startsWith('CBSE')) return p >= 91 ? 'A1' : p >= 81 ? 'A2' : p >= 71 ? 'B1' : p >= 61 ? 'B2' : p >= 51 ? 'C1' : p >= 41 ? 'C2' : p >= 33 ? 'D' : 'E';
    return gradeFor(p);
  }

  @override
  List<Object?> get props => [
    id,
    name,
    date,
    subjects,
    remarks,
    rank,
    classSize, calculation, rounding, absentRule, gradingScale, reportBatchId, expectedSubjects,
  ];
}
