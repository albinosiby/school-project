import '../../homework/models/homework_models.dart';
import '../models/document_request_models.dart';

abstract class IDocumentRequestRepository {
  /// Cache-first: the cached requests of [childId] (if any), then the fresh ones; re-emits on every change.
  Stream<List<DocRequest>> watchRequests(String childId);

  /// Uploads [files] (1-5 photos / PDFs, 15 MB each) with an optional [note] for request [requestId] of [childId];
  /// replaces an earlier upload. Throws [AppException] with a message to show on failure.
  Future<void> upload({required String childId, required String requestId, required List<PickedHandin> files, String note = ''});
}

const docUploadMaxFiles = 5;

/// Checks picked files against the upload limits; returns the problem to show, or null.
String? docUploadProblem(List<PickedHandin> files, String note) {
  if (files.isEmpty) return 'Add a photo or PDF of the document.';
  if (files.length > docUploadMaxFiles) return 'Upload at most $docUploadMaxFiles files.';
  for (final f in files) {
    if (PickedHandin.mimeOf(f.name) == null && !f.mime.startsWith('image/') && f.mime != 'application/pdf') {
      return '${f.name}: only photos and PDF files can be uploaded.';
    }
    if (f.size > PickedHandin.maxBytes) return '${f.name} is larger than 15 MB.';
    if (f.size <= 0) return '${f.name} is empty.';
  }
  if (note.length > 300) return 'Keep the note under 300 characters.';
  return null;
}
