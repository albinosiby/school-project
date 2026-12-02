import 'dart:async';
import '../../../di/demo_data.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/cache_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../../homework/models/homework_models.dart';
import '../models/document_request_models.dart';
import 'document_request_repository_interface.dart';

/// Demo requests (Aarav: one to upload, one asked again, one received; Ananya: none). Uploads stay in memory.
class MockDocumentRequestRepository implements IDocumentRequestRepository {
  MockDocumentRequestRepository(this._cache);
  final CacheService _cache;
  final _uploads = <String, (List<PickedHandin>, String)>{};
  final _changes = StreamController<void>.broadcast();

  List<DocRequest> _build(String childId) {
    if (childId != DemoData.aarav.id) return const [];
    final t = dateOnly(DateTime.now());
    final base = [
      DocRequest(id: 'dr_${childId}_1', studentId: childId, doc: 'Medical Fitness Certificate', due: plusDays(5, from: t), note: 'Issued within the last 6 months.',
          teacher: 'Mrs. Anita Sharma', priority: 'Urgent'),
      DocRequest(id: 'dr_${childId}_2', studentId: childId, doc: 'Aadhaar Card Copy', due: plusDays(2, from: t), teacher: 'Mrs. Anita Sharma',
          status: DocRequestStatus.reupload, reuploadNote: 'The back side is missing. Please upload both sides.',
          files: const [HandinFile(name: 'aadhaar_front.jpg', type: 'image/jpeg', size: 240000)], submittedAt: plusDays(-3, from: t)),
      DocRequest(id: 'dr_${childId}_3', studentId: childId, doc: 'Birth Certificate', due: plusDays(-10, from: t), teacher: 'Mrs. Anita Sharma',
          status: DocRequestStatus.received, files: const [HandinFile(name: 'birth_certificate.pdf', type: 'application/pdf', size: 480000)],
          receivedAt: plusDays(-8, from: t)),
    ];
    return sortDocRequests([
      for (final r in base)
        if (_uploads[r.id] case (final files, final note))
          DocRequest(id: r.id, studentId: r.studentId, doc: r.doc, due: r.due, priority: r.priority, note: r.note, teacher: r.teacher,
              status: DocRequestStatus.submitted, submissionNote: note, submittedAt: DateTime.now(),
              files: [for (final f in files) HandinFile(name: f.name, type: f.mime, size: f.size)])
        else
          r,
    ]);
  }

  @override
  Stream<List<DocRequest>> watchRequests(String childId) => cacheFirst(
    cache: _cache,
    key: 'doc_requests:$childId',
    fetch: () async {
      await MockLatency.wait();
      return _build(childId);
    },
    refetch: () async => _build(childId),
    refreshOn: _changes.stream,
  );

  @override
  Future<void> upload({required String childId, required String requestId, required List<PickedHandin> files, String note = ''}) async {
    final problem = docUploadProblem(files, note);
    if (problem != null) throw AppException(message: problem);
    await MockLatency.wait();
    _uploads[requestId] = (List.of(files), note.trim());
    _changes.add(null);
  }
}
