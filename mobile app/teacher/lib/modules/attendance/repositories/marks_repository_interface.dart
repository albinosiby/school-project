import '../models/marks_models.dart';

/// Exams and per-student marks.
abstract class IMarksRepository {
  Future<List<Exam>> getExams();
  Future<List<StudentMark>> getMarks({String? examId});
  Future<List<UnlockRequest>> getUnlockRequests();
  /// Inserts or replaces the mark with id `${examId}_$studentId`.
  Future<void> saveMark(StudentMark mark);
  Future<void> submitExam(String examId);
  Future<void> requestUnlock(UnlockRequest req);
  Future<void> withdrawUnlock(String id);
  Stream<void> watch();
}
