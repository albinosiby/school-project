import 'package:equatable/equatable.dart';

int _int(dynamic v, [int d = 0]) => (v as num?)?.toInt() ?? d;

/// One question of an online test. [correct] is the index of the right option.
class TestQuestion extends Equatable {
  const TestQuestion({required this.id, this.section = 'A', this.type = 'MCQ', required this.prompt, this.marks = 1, this.options = const [], this.correct = 0});
  final String id, section, type, prompt;
  final int marks, correct;
  final List<String> options;

  factory TestQuestion.fromJson(Map<String, dynamic> j) => TestQuestion(
        id: '${j['id'] ?? ''}', section: '${j['section'] ?? 'A'}', type: '${j['type'] ?? 'MCQ'}', prompt: '${j['prompt'] ?? ''}', marks: _int(j['marks'], 1),
        options: [for (final o in (j['options'] as List? ?? const [])) '$o'], correct: _int(j['correct']),
      );
  Map<String, dynamic> toJson() => {'id': id, 'section': section, 'type': type, 'prompt': prompt, 'marks': marks, 'options': options, 'correct': correct};

  @override
  List<Object?> get props => [id, section, type, prompt, marks, options, correct];
}

/// Results summary of a completed test.
class TestResults extends Equatable {
  const TestResults({required this.submitted, required this.avg, required this.high, required this.low});
  final int submitted, avg, high, low;
  factory TestResults.fromJson(Map<String, dynamic> j) => TestResults(submitted: _int(j['submitted']), avg: _int(j['avg']), high: _int(j['high']), low: _int(j['low']));
  Map<String, dynamic> toJson() => {'submitted': submitted, 'avg': avg, 'high': high, 'low': low};
  @override
  List<Object?> get props => [submitted, avg, high, low];
}

/// An online test (collection `ts_tests`). [status]: `draft`, `upcoming`, `live`, `completed`. [cutoff] is a percentage.
/// Published tests reach the class through `par_tests` (functions/onlineTests.js); [classId] is the class they go to and
/// [startedAt] (set on start) opens the answer window of [duration] minutes.
class OnlineTest extends Equatable {
  const OnlineTest({
    required this.id, this.code = '', required this.title, required this.cls, required this.subject, this.type = 'Unit Test', this.status = 'draft',
    this.date = '', this.time = '09:30', this.duration = 45, this.students = 40, this.cutoff = 36, this.proctor = true, this.grace = true, this.notify = true,
    this.nq = 0, this.results, this.questions = const [], this.classId = '', this.startedAt = '',
  });

  final String id, code, title, cls, subject, type, status, date, time, classId, startedAt;
  final int duration, students, cutoff, nq;
  final bool proctor, grace, notify;
  final TestResults? results;
  final List<TestQuestion> questions;

  int get totalMarks => questions.fold(0, (a, q) => a + q.marks);
  bool get mcqOnly => questions.isNotEmpty && questions.every((q) => q.type == 'MCQ');

  factory OnlineTest.fromJson(Map<String, dynamic> j) => OnlineTest(
        id: '${j['id'] ?? ''}', code: '${j['code'] ?? ''}', title: '${j['title'] ?? ''}', cls: '${j['cls'] ?? ''}', subject: '${j['subject'] ?? ''}',
        type: '${j['type'] ?? 'Unit Test'}', status: '${j['status'] ?? 'draft'}', date: '${j['date'] ?? ''}', time: '${j['time'] ?? '09:30'}',
        duration: _int(j['duration'], 45), students: _int(j['students'], 40), cutoff: _int(j['cutoff'], 36), proctor: j['proctor'] == true,
        grace: j['grace'] == true, notify: j['notify'] == true, nq: _int(j['nq']),
        results: j['results'] is Map ? TestResults.fromJson(Map<String, dynamic>.from(j['results'] as Map)) : null,
        questions: [for (final q in (j['questions'] as List? ?? const [])) TestQuestion.fromJson(Map<String, dynamic>.from(q as Map))],
        classId: '${j['classId'] ?? ''}', startedAt: '${j['startedAt'] ?? ''}',
      );

  Map<String, dynamic> toJson() => {
        'id': id, 'code': code, 'title': title, 'cls': cls, 'subject': subject, 'type': type, 'status': status, 'date': date, 'time': time,
        'duration': duration, 'students': students, 'cutoff': cutoff, 'proctor': proctor, 'grace': grace, 'notify': notify, 'nq': nq,
        'results': results?.toJson(), 'questions': [for (final q in questions) q.toJson()],
        if (classId.isNotEmpty) 'classId': classId,
        if (startedAt.isNotEmpty) 'startedAt': startedAt,
      };

  OnlineTest copyWith({
    String? id, String? code, String? title, String? cls, String? subject, String? type, String? status, String? date, String? time, int? duration,
    int? students, int? cutoff, bool? proctor, bool? grace, bool? notify, int? nq, TestResults? results, bool clearResults = false, List<TestQuestion>? questions,
    String? classId, String? startedAt,
  }) =>
      OnlineTest(
        id: id ?? this.id, code: code ?? this.code, title: title ?? this.title, cls: cls ?? this.cls, subject: subject ?? this.subject, type: type ?? this.type,
        status: status ?? this.status, date: date ?? this.date, time: time ?? this.time, duration: duration ?? this.duration, students: students ?? this.students,
        cutoff: cutoff ?? this.cutoff, proctor: proctor ?? this.proctor, grace: grace ?? this.grace, notify: notify ?? this.notify, nq: nq ?? this.nq,
        results: clearResults ? null : (results ?? this.results), questions: questions ?? this.questions,
        classId: classId ?? this.classId, startedAt: startedAt ?? this.startedAt,
      );

  @override
  List<Object?> get props => [id, code, title, cls, subject, type, status, date, time, duration, students, cutoff, proctor, grace, notify, nq, results, questions, classId, startedAt];
}

/// Multiple choice and true / false are marked by the server; short answers by the teacher.
bool autoGraded(TestQuestion q) => q.type == 'MCQ' || q.type == 'True / False';

/// One child's graded answer sheet (`ts_test_results/{testId}_{studentId}`, written by functions/onlineTests.js).
/// [answers]: option index (int) or text; [manual]: the teacher's marks for short answers; [marks]: per question.
class TestResult extends Equatable {
  const TestResult({
    required this.id, required this.testId, required this.studentId, this.name = '', this.roll, this.answers = const {}, this.manual = const {},
    this.marks = const {}, this.score = 0, this.total = 0, this.pending = 0, this.percent = 0, this.submittedAt = '',
  });
  final String id, testId, studentId, name, submittedAt;
  final int? roll;
  final Map<String, Object> answers;
  final Map<String, int> manual, marks;
  final int score, total, pending, percent;

  static Map<String, int> _ints(Object? v) => {
        for (final e in (v is Map ? v : const {}).entries)
          if (e.value is num) '${e.key}': (e.value as num).toInt(),
      };

  factory TestResult.fromJson(Map<String, dynamic> j) => TestResult(
        id: '${j['id'] ?? ''}', testId: '${j['testId'] ?? ''}', studentId: '${j['studentId'] ?? ''}', name: '${j['name'] ?? ''}',
        roll: (j['roll'] as num?)?.toInt(),
        answers: {
          for (final e in (j['answers'] is Map ? j['answers'] as Map : const {}).entries)
            if (e.value is num || e.value is String) '${e.key}': e.value is num ? (e.value as num).toInt() : '${e.value}',
        },
        manual: _ints(j['manual']), marks: _ints(j['marks']), score: _int(j['score']), total: _int(j['total']), pending: _int(j['pending']),
        percent: _int(j['percent']), submittedAt: '${j['submittedAt'] ?? ''}',
      );

  /// The answer as the teacher reads it: "B. option" for choices, the text for short answers.
  String answerText(TestQuestion q) {
    final a = answers[q.id];
    if (a == null || '$a'.trim().isEmpty) return 'No answer';
    if (a is int) return a >= 0 && a < q.options.length ? '${String.fromCharCode(65 + a)}. ${q.options[a]}' : 'No answer';
    return '$a';
  }

  @override
  List<Object?> get props => [id, testId, studentId, name, roll, answers, manual, marks, score, total, pending, percent, submittedAt];
}

/// The server's grading (gradeAnswers in functions/onlineTests.js), so a mark shows at once.
({Map<String, int> marks, int score, int total, int pending, int percent}) gradeAnswers(List<TestQuestion> qs, Map<String, Object> answers, Map<String, int> manual) {
  final marks = <String, int>{};
  var score = 0, total = 0, pending = 0;
  for (final q in qs) {
    final m = q.marks < 0 ? 0 : q.marks;
    total += m;
    final a = answers[q.id];
    if (autoGraded(q)) {
      marks[q.id] = a != null && a == q.correct ? m : 0;
    } else if (a == null || '$a'.trim().isEmpty) {
      marks[q.id] = 0;
    } else if (manual[q.id] != null) {
      marks[q.id] = manual[q.id]!.clamp(0, m);
    } else {
      pending++;
      continue;
    }
    score += marks[q.id]!;
  }
  return (marks: marks, score: score, total: total, pending: pending, percent: total == 0 ? 0 : (score * 100 / total).round());
}

/// Submissions, average percentage, highest and lowest score of [results] (summaryOf in functions/onlineTests.js).
TestResults resultsSummary(List<TestResult> results) {
  if (results.isEmpty) return const TestResults(submitted: 0, avg: 0, high: 0, low: 0);
  final scores = [for (final r in results) r.score];
  final total = results.fold<int>(0, (a, r) => a + r.total);
  final sum = scores.fold<int>(0, (a, b) => a + b);
  return TestResults(
    submitted: results.length, avg: total == 0 ? 0 : (sum * 100 / total).round(),
    high: scores.reduce((a, b) => a > b ? a : b), low: scores.reduce((a, b) => a < b ? a : b),
  );
}
