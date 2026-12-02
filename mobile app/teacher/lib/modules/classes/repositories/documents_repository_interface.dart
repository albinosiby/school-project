import '../models/classes_models.dart';

/// A student's document vault and the document requests sent to their guardians.
abstract class IDocumentsRepository {
  Future<List<StudentDocument>> getDocuments(String studentId);
  /// Open requests (pending, uploaded by the guardian, asked again); [open] false = received ones.
  Future<List<DocumentRequest>> getRequests(String studentId, {bool open = true});
  Future<DocumentRequest> addRequest(DocumentRequest request);
  /// Marks the request received and files the document in the vault.
  Future<void> markReceived(DocumentRequest request);
  /// Asks the guardians for the document again; [note] is shown to them in the parent app.
  Future<void> askAgain(DocumentRequest request, String note);
  Future<void> cancelRequest(String id);
  Stream<void> watch();
}
