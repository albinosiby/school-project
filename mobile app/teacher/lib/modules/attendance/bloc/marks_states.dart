import 'package:school_sync/school_sync.dart';
import 'package:equatable/equatable.dart';
import '../../school/models/school_models.dart';
import '../models/attendance_models.dart';
import '../models/marks_models.dart';
import 'load_status.dart';

class MarksState extends Equatable {
  const MarksState({
    this.policyVersion = '',
    this.status = LoadStatus.initial,
    this.exams = const [],
    this.marks = const [],
    this.unlockRequests = const [],
    this.classes = const [],
    this.students = const [],
    this.records = const [],
    this.examId = '',
    this.filter = 'All',
    this.query = '',
    this.teacherName = '',
    this.notice,
  });
  final String policyVersion;
  final LoadStatus status;
  final List<Exam> exams;
  final List<StudentMark> marks;
  final List<UnlockRequest> unlockRequests;
  final List<SchoolClass> classes;
  final List<Student> students;

  /// Attendance records (for the per-student attendance %).
  final List<AttendanceRecord> records;
  final String examId, filter, query, teacherName;

  /// One-off message for the screen (e.g. why a sheet could not be submitted); cleared with [MarksNoticeDismissed].
  final String? notice;

  Exam? get exam => exams.where((e) => e.id == examId).firstOrNull ?? exams.firstOrNull;
  UnlockRequest? unlockFor(Exam ex) => unlockRequests.where((r) =>
      (ex.paperId.isNotEmpty ? r.paperId == ex.paperId : ex.id.startsWith('${r.paperId}@')) && r.classId == ex.classId).firstOrNull;
  SchoolClass? classById(String id) => classes.where((c) => c.id == id).firstOrNull;
  List<Student> rosterOf(String classId) => [
    for (final s in students)
      if (s.classId == classId) s,
  ]..sort((a, b) => a.roll.compareTo(b.roll));

  /// The sheet's roster when there is one, else the paper's candidates, else the whole class.
  List<Student> examRoster(Exam ex) {
    final ids = ex.rosterIds ?? ex.studentIds;
    return rosterOf(ex.classId).where((student) => ids == null || ids.contains(student.id)).toList();
  }

  List<Student> get roster => exam == null ? const [] : examRoster(exam!);

  Map<String, StudentMark> marksOf(String examId) => {
    for (final m in marks)
      if (m.examId == examId) m.studentId: m,
  };
  StudentMark? markOf(String examId, String studentId) => marks.where((m) => m.examId == examId && m.studentId == studentId).firstOrNull;
  ExamStats statsOf(Exam ex) => examStats(ex, [for (final s in examRoster(ex)) s.id], marksOf(ex.id));

  bool isPending(String examId, String studentId) {
    final m = markOf(examId, studentId);
    return m == null || !m.entered;
  }

  bool isAbsent(String examId, String studentId) => markOf(examId, studentId)?.absent == true;

  /// Roster after the search query and filter.
  List<Student> get shown {
    final ex = exam;
    if (ex == null) return const [];
    final q = query.trim().toLowerCase();
    return roster.where((s) {
      if (q.isNotEmpty && !(s.name.toLowerCase().contains(q) || '${s.roll}'.contains(q))) return false;
      return switch (filter) {
        'Pending' => isPending(ex.id, s.id),
        'Graded' => !isPending(ex.id, s.id) && !isAbsent(ex.id, s.id),
        'Absent' => isAbsent(ex.id, s.id),
        _ => true,
      };
    }).toList();
  }

  double attendanceRate(Student s) => studentRate(dailyRecords(records, s.classId), s.id, admissionDate: s.admissionDate);

  MarksState copyWith({
    LoadStatus? status,
    List<Exam>? exams,
    List<StudentMark>? marks,
    List<UnlockRequest>? unlockRequests,
    List<SchoolClass>? classes,
    List<Student>? students,
    List<AttendanceRecord>? records,
    String? examId,
    String? filter,
    String? query,
    String? teacherName,
    String? notice,
    bool clearNotice = false,
  }) => MarksState(
    policyVersion: SchoolPolicyRuntime.current.version,
    status: status ?? this.status,
    exams: exams ?? this.exams,
    marks: marks ?? this.marks,
    unlockRequests: unlockRequests ?? this.unlockRequests,
    classes: classes ?? this.classes,
    students: students ?? this.students,
    records: records ?? this.records,
    examId: examId ?? this.examId,
    filter: filter ?? this.filter,
    query: query ?? this.query,
    teacherName: teacherName ?? this.teacherName,
    notice: clearNotice ? null : notice ?? this.notice,
  );

  @override
  List<Object?> get props => [policyVersion, status, exams, marks, unlockRequests, classes, students, records, examId, filter, query, teacherName, notice];
}
