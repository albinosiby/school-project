import 'dart:io';
import 'dart:typed_data';
import 'package:firebase_storage/firebase_storage.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../../homework/models/homework_models.dart';
import '../../homework/repositories/homework_repository_interface.dart' show safeHandinName;
import '../models/document_request_models.dart';
import 'document_request_repository_interface.dart';

/// Uploads one picked file to Storage at [path]; returns its download URL. Replaceable in tests.
typedef DocFileUploader = Future<String> Function(String path, PickedHandin file, String mime);

/// `par_doc_requests/{requestId}`: the documents teachers asked for (data contract 13.12).
/// Uploads: files to Storage `schools/{sid}/doc-requests/{requestId}/…`, then `par_doc_submissions/{requestId}`; a
/// Cloud Function checks it and puts it on the teacher's request, which comes back here as `submission`.
class FirebaseDocumentRequestRepository implements IDocumentRequestRepository {
  FirebaseDocumentRequestRepository(this._session, {DocFileUploader? uploader}) : _uploader = uploader; // ignore: prefer_initializing_formals
  final ParentSession _session;
  final DocFileUploader? _uploader;

  @override
  Stream<List<DocRequest>> watchRequests(String childId) => _session.whenReady(
    () => _session.col('par_doc_requests').where('studentId', isEqualTo: childId).snapshots().map(
      (q) => sortDocRequests([for (final d in q.docs) fromDoc(d.id, d.data())]),
    ),
  );

  static Future<String> _storageUpload(String path, PickedHandin f, String mime) async {
    final ref = FirebaseStorage.instance.ref(path);
    final meta = SettableMetadata(contentType: mime);
    if (f.bytes != null) {
      await ref.putData(Uint8List.fromList(f.bytes!), meta);
    } else if (f.path != null) {
      await ref.putFile(File(f.path!), meta);
    } else {
      throw AppException(message: '${f.name} could not be read.');
    }
    return ref.getDownloadURL();
  }

  @override
  Future<void> upload({required String childId, required String requestId, required List<PickedHandin> files, String note = ''}) async {
    final problem = docUploadProblem(files, note);
    if (problem != null) throw AppException(message: problem);
    final sid = _session.schoolId;
    if (sid.isEmpty || _session.uid.isEmpty) throw AppException(message: 'Sign in again to upload documents.');
    final upload = _uploader ?? _storageUpload;
    final uploaded = <Map<String, dynamic>>[];
    try {
      for (final f in files) {
        final mime = PickedHandin.mimeOf(f.name) ?? f.mime;
        final path = 'schools/$sid/doc-requests/$requestId/${DateTime.now().millisecondsSinceEpoch}_${safeHandinName(f.name)}';
        uploaded.add({'name': f.name, 'url': await upload(path, f, mime), 'path': path, 'type': mime, 'size': f.size});
      }
    } on AppException {
      rethrow;
    } on FirebaseException catch (e) {
      throw AppException(
        message: e.code == 'unauthorized' ? 'This request no longer accepts uploads.' : 'Upload failed. Check your connection and try again.',
      );
    }
    final now = nowUtc();
    try {
      await _session.col('par_doc_submissions').doc(requestId).set({
        'studentId': childId,
        'requestId': requestId,
        'uid': _session.uid,
        'files': uploaded,
        'note': note.trim(),
        'submittedAt': now,
        'updatedAt': now,
      });
    } on FirebaseException catch (e) {
      throw AppException(
        message: e.code == 'permission-denied' ? 'This request no longer accepts uploads.' : 'Could not send the document. Try again.',
      );
    }
  }

  static DocRequest fromDoc(String id, Json d) {
    final sub = d['submission'] is Map ? Map<String, dynamic>.from(d['submission'] as Map) : const <String, dynamic>{};
    return DocRequest(
      id: '${d['requestId'] ?? id}',
      studentId: '${d['studentId'] ?? ''}',
      doc: '${d['doc'] ?? 'Document'}',
      due: parseDay(d['due']),
      priority: '${d['priority'] ?? 'Normal'}',
      note: '${d['note'] ?? ''}',
      teacher: '${d['teacher'] ?? ''}',
      status: DocRequestStatusX.parse(d['status']),
      reuploadNote: '${d['reuploadNote'] ?? ''}',
      files: [
        for (final f in (sub['files'] as List?) ?? const [])
          if (f is Map && '${f['url'] ?? ''}'.startsWith('https://')) HandinFile.fromJson(Map<String, dynamic>.from(f)),
      ],
      submissionNote: '${sub['note'] ?? ''}',
      submittedAt: parseTime(sub['submittedAt'])?.toLocal(),
      receivedAt: parseTime(d['receivedAt'])?.toLocal(),
    );
  }
}
