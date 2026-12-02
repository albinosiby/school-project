import 'package:equatable/equatable.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../homework/models/homework_models.dart';

/// Where a document request stands for the guardian.
enum DocRequestStatus { pending, submitted, reupload, received }

extension DocRequestStatusX on DocRequestStatus {
  static DocRequestStatus parse(Object? v) => switch ('${v ?? ''}'.toLowerCase()) {
    'submitted' => DocRequestStatus.submitted,
    'reupload' => DocRequestStatus.reupload,
    'received' => DocRequestStatus.received,
    _ => DocRequestStatus.pending,
  };
}

/// A document a teacher asked this child's guardians for (`par_doc_requests`, data contract 13.12), with what the
/// guardian uploaded so far.
class DocRequest extends Equatable {
  const DocRequest({
    required this.id,
    required this.studentId,
    required this.doc,
    this.due,
    this.priority = 'Normal',
    this.note = '',
    this.teacher = '',
    this.status = DocRequestStatus.pending,
    this.reuploadNote = '',
    this.files = const [],
    this.submissionNote = '',
    this.submittedAt,
    this.receivedAt,
  });
  final String id, studentId, doc, priority, note, teacher, reuploadNote, submissionNote;
  final DateTime? due, submittedAt, receivedAt;
  final DocRequestStatus status;
  final List<HandinFile> files;

  bool get urgent => priority == 'Urgent';
  /// The guardian can upload (or replace the upload) until the school has received the document.
  bool get canUpload => status != DocRequestStatus.received;
  bool overdueAt(DateTime now) =>
      (status == DocRequestStatus.pending || status == DocRequestStatus.reupload) && due != null && dateOnly(due!).isBefore(dateOnly(now));

  /// "Upload needed", "Overdue", "Sent · waiting for the teacher", "Upload again", "Received".
  String labelAt(DateTime now) => switch (status) {
    DocRequestStatus.received => 'Received',
    DocRequestStatus.submitted => 'Sent',
    DocRequestStatus.reupload => 'Upload again',
    DocRequestStatus.pending => overdueAt(now) ? 'Overdue' : 'Upload needed',
  };

  @override
  List<Object?> get props => [id, studentId, doc, due, priority, note, teacher, status, reuploadNote, files, submissionNote, submittedAt, receivedAt];
}

/// Open requests first (asked again, then by due day), then the sent and received ones.
List<DocRequest> sortDocRequests(List<DocRequest> list) {
  int rank(DocRequest r) => switch (r.status) {
    DocRequestStatus.reupload => 0,
    DocRequestStatus.pending => 1,
    DocRequestStatus.submitted => 2,
    DocRequestStatus.received => 3,
  };
  final far = DateTime(9999);
  return [...list]..sort((a, b) {
    final c = rank(a).compareTo(rank(b));
    return c != 0 ? c : (a.due ?? far).compareTo(b.due ?? far);
  });
}
