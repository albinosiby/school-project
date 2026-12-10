import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/modules/marks/models/marks_models.dart';
import 'package:parent_app/modules/marks/repositories/firebase_marks_repository.dart';

void main() {
  test('published consolidated snapshots override subject projections using the newest version', () {
    final entry = {'paper': {'subject': 'English', 'theory': 80, 'internal': 20, 'practical': 0, 'weight': 2}, 'mark': {'status': 'Present'}, 'result': {'total': 75, 'grade': 'B1', 'state': 'verified'}};
    final report = <String, dynamic>{'cycleId': 'c1', 'exam': 'Term 1', 'batchId': 'new', 'date': '2026-12-10', 'status': 'Published', 'publishedAt': '2026-12-11', 'entries': [entry], 'resultRules': {'calculation': 'weighted'}, 'scale': 'CBSE'};
    final result = FirebaseMarksRepository.mergePublished([{'cycleId': 'c1', 'exam': 'Old projection', 'subject': 'English', 'obtained': 1, 'max': 100}], [
      {...report, 'batchId': 'old', 'publishedAt': '2026-12-10'}, report,
      {...report, 'batchId': 'preview', 'status': 'Preview', 'publishedAt': '2026-12-12'},
    ]).single;
    expect(result.reportBatchId, 'new'); expect(result.obtained, 75); expect(result.subjects.single.weight, 2);
    expect(result.calculation, 'weighted'); expect(result.subjects.single.grade, 'B1');
  });
  test('question-wise marks come with a subject, and stay when a report card is published', () {
    final questionWise = {
      'total': 11, 'max': 14, 'attempted': 6, 'count': 7,
      'sections': [
        {'key': 'a', 'name': 'Section A', 'marks': 1, 'attempt': 4, 'max': 4, 'scored': 2, 'attempted': 3,
          'questions': [{'n': 1, 'score': 1, 'counts': true}, {'n': 2, 'score': 0, 'counts': true}, {'n': 3, 'score': null, 'counts': false}, {'n': 4, 'score': 1, 'counts': true}]},
        {'key': 'b', 'name': 'Section B', 'marks': 5, 'attempt': 2, 'max': 10, 'scored': 9, 'attempted': 3,
          'questions': [{'n': 5, 'score': 3, 'counts': false}, {'n': 6, 'score': 5, 'counts': true}, {'n': 7, 'score': 4, 'counts': true}]},
      ],
    };
    final row = <String, dynamic>{'cycleId': 'c1', 'exam': 'Internal exam 1', 'subject': 'Physics', 'obtained': 11, 'max': 14, 'questionWise': questionWise};
    final q = FirebaseMarksRepository.group([row]).single.subjects.single.questionWise!;
    expect([q.total, q.max, q.attempted, q.count], [11, 14, 6, 7]);
    expect(q.sections.map((s) => [s.name, s.scored, s.max, s.attempt, s.attempted]), [['Section A', 2, 4, 4, 3], ['Section B', 9, 10, 2, 3]]);
    expect(q.sections.first.questions[2], const QuestionMark(number: 3, counts: false));
    expect(q.sections.last.questions.first, const QuestionMark(number: 5, score: 3, counts: false));
    // a subject entered as a total has none
    expect(FirebaseMarksRepository.group([{...row, 'questionWise': null}]).single.subjects.single.questionWise, isNull);
    final entry = {'paper': {'subject': 'Physics', 'theory': 14, 'internal': 0, 'practical': 0}, 'mark': {'status': 'Present'}, 'result': {'total': 11, 'grade': 'B1', 'state': 'verified'}};
    final published = FirebaseMarksRepository.mergePublished([row], [{'cycleId': 'c1', 'exam': 'Internal exam 1', 'batchId': 'b1', 'date': '2026-12-10', 'status': 'Published', 'publishedAt': '2026-12-11', 'entries': [entry]}]).single;
    expect(published.reportBatchId, 'b1');
    expect(published.subjects.single.questionWise, q);
  });
  const subjects = [SubjectMark(subject: 'English', obtained: 80, max: 100, weight: 3), SubjectMark(subject: 'Maths', obtained: 20, max: 50)];
  test('school result methods apply total, average and weighted calculations', () {
    final date = DateTime(2026);
    expect(ExamResult(id: 'a', name: 'Term', date: date, subjects: subjects, rounding: 'one-decimal').percent, 66.7);
    expect(ExamResult(id: 'a', name: 'Term', date: date, subjects: subjects, calculation: 'average').percent, 60);
    expect(ExamResult(id: 'a', name: 'Term', date: date, subjects: subjects, calculation: 'weighted').percent, 70);
  });
  test('grade-only and exempt subjects do not dilute numeric results', () {
    const descriptor = SubjectMark(subject: 'Art', obtained: 0, max: 0, assessmentMode: 'grade', recordedGrade: 'Secure');
    final result = ExamResult(id: 'a', name: 'Term', date: DateTime(2026), subjects: [subjects.first, descriptor, const SubjectMark(subject: 'PE', obtained: 0, max: 100, status: 'Exempt')]);
    expect(result.percent, 80);
    expect(descriptor.grade, 'Secure');
  });
  test('missing marks remain incomplete and keep the school grade', () {
    final result = ExamResult(id: 'a', name: 'Term', date: DateTime(2026), subjects: const [SubjectMark(subject: 'English', obtained: 0, max: 100, incomplete: true)]);
    expect(result.complete, isFalse);
    expect(result.grade, '--');
  });
}
