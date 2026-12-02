import 'package:equatable/equatable.dart';

int _int(Object? v, [int d = 0]) => (v as num?)?.toInt() ?? d;
DateTime? _ms(Object? v) => v is num ? DateTime.fromMillisecondsSinceEpoch(v.toInt()) : null;

/// One question as parents see it: never the answer key.
class TestItem extends Equatable {
  const TestItem({required this.id, this.section = 'A', this.type = 'MCQ', required this.prompt, this.marks = 1, this.options = const []});
  final String id, section, type, prompt;
  final int marks;
  final List<String> options;

  /// Short answers are typed; multiple choice and true / false are picked (the answer is the option index).
  bool get typed => type != 'MCQ' && type != 'True / False';

  factory TestItem.fromJson(Map<String, dynamic> j) => TestItem(
        id: '${j['id'] ?? ''}', section: '${j['section'] ?? 'A'}', type: '${j['type'] ?? 'MCQ'}', prompt: '${j['prompt'] ?? ''}',
        marks: _int(j['marks'], 1), options: [for (final o in (j['options'] as List? ?? const [])) '$o'],
      );

  @override
  List<Object?> get props => [id, section, type, prompt, marks, options];
}

/// The child's score once the teacher has ended the test (results published).
class TestScore extends Equatable {
  const TestScore({required this.score, required this.total, required this.percent, this.pending = 0, this.marks = const {}});
  final int score, total, percent, pending;
  final Map<String, int> marks;

  factory TestScore.fromJson(Map<String, dynamic> j) => TestScore(
        score: _int(j['score']), total: _int(j['total']), percent: _int(j['percent']), pending: _int(j['pending']),
        marks: {for (final e in (j['marks'] is Map ? j['marks'] as Map : const {}).entries) if (e.value is num) '${e.key}': (e.value as num).toInt()},
      );

  @override
  List<Object?> get props => [score, total, percent, pending, marks];
}

enum TestPhase { upcoming, open, timeUp, submitted, ended }

/// `par_tests/{studentId}_{testId}` (functions/onlineTests.js, DATA_CONTRACT 13.10): a published online test of the
/// child's class. Once the teacher starts it, the child may answer from [opensAt] until [endsAt] (the timer); the
/// answer sheet is accepted until [closesAt].
class ChildTest extends Equatable {
  const ChildTest({
    required this.id, required this.title, this.subject = '', this.type = 'Unit Test', this.code = '', this.status = 'upcoming', this.date = '',
    this.time = '', this.duration = 45, this.totalMarks = 0, this.cutoff = 0, this.questions = const [], this.opensAt, this.endsAt, this.closesAt,
    this.submittedAt, this.score,
  });

  final String id, title, subject, type, code, status, date, time;
  final int duration, totalMarks, cutoff;
  final List<TestItem> questions;
  final DateTime? opensAt, endsAt, closesAt, submittedAt;
  final TestScore? score;

  bool get submitted => submittedAt != null;

  TestPhase phaseAt(DateTime now) {
    if (status == 'completed') return TestPhase.ended;
    if (submitted) return TestPhase.submitted;
    if (status != 'live' || opensAt == null || endsAt == null) return TestPhase.upcoming;
    return now.isBefore(endsAt!) ? TestPhase.open : TestPhase.timeUp;
  }

  bool canStartAt(DateTime now) => phaseAt(now) == TestPhase.open;

  /// Time left on the timer: up to [endsAt], never more than [duration].
  Duration remainingAt(DateTime now) {
    final end = endsAt;
    if (end == null) return Duration.zero;
    final left = end.difference(now);
    final max = Duration(minutes: duration);
    return left.isNegative ? Duration.zero : (left > max ? max : left);
  }

  factory ChildTest.fromJson(Map<String, dynamic> j) {
    final sub = j['submission'] is Map ? Map<String, dynamic>.from(j['submission'] as Map) : null;
    final res = j['result'] is Map ? Map<String, dynamic>.from(j['result'] as Map) : null;
    return ChildTest(
      id: '${j['testId'] ?? j['id'] ?? ''}', title: '${j['title'] ?? 'Online test'}', subject: '${j['subject'] ?? ''}', type: '${j['type'] ?? 'Unit Test'}',
      code: '${j['code'] ?? ''}', status: '${j['status'] ?? 'upcoming'}', date: '${j['date'] ?? ''}', time: '${j['time'] ?? ''}',
      duration: _int(j['duration'], 45), totalMarks: _int(j['totalMarks']), cutoff: _int(j['cutoff']),
      questions: [for (final q in (j['questions'] as List? ?? const [])) if (q is Map) TestItem.fromJson(Map<String, dynamic>.from(q))],
      opensAt: _ms(j['opensAtMs']), endsAt: _ms(j['endsAtMs']), closesAt: _ms(j['closesAtMs']),
      submittedAt: sub == null ? null : (DateTime.tryParse('${sub['submittedAt'] ?? ''}') ?? DateTime.fromMillisecondsSinceEpoch(0)),
      score: res == null || j['status'] != 'completed' ? null : TestScore.fromJson(res),
    );
  }

  ChildTest copyWith({DateTime? submittedAt}) => ChildTest(
        id: id, title: title, subject: subject, type: type, code: code, status: status, date: date, time: time, duration: duration,
        totalMarks: totalMarks, cutoff: cutoff, questions: questions, opensAt: opensAt, endsAt: endsAt, closesAt: closesAt,
        submittedAt: submittedAt ?? this.submittedAt, score: score,
      );

  @override
  List<Object?> get props => [id, title, subject, type, code, status, date, time, duration, totalMarks, cutoff, questions, opensAt, endsAt, closesAt, submittedAt, score];
}

/// Answers worth sending: the test's own questions only, an option index in range or non-blank text (max 2000).
Map<String, Object> cleanTestAnswers(ChildTest t, Map<String, Object> answers) => {
      for (final q in t.questions)
        if (answers[q.id] case final a?)
          if (q.typed ? a is String && a.trim().isNotEmpty : a is int && a >= 0 && a < q.options.length)
            q.id: a is String ? (a.trim().length > 2000 ? a.trim().substring(0, 2000) : a.trim()) : a,
    };
