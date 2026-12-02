import 'dart:async';
import 'dart:convert';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_storage/firebase_storage.dart';
import '../../../config/app_config.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/services/firebase/parent_session.dart';
import '../../../utils/services/link_launcher.dart';
import '../../family/models/family_models.dart';
import '../models/certificate_models.dart';
import '../models/student_models.dart';
import 'student_repository_interface.dart';

/// The child's profile from the school record (`students`, `classes`, `school`) with attendance from
/// `par_attendance`, the score from published results (`par_results`) and the school bus from `par_transport` (§14.9).
/// Documents are the admission documents the office uploaded (`par_documents`, §13.13, never the caste certificate).
/// Medical details and house are not kept by the school system yet and show as not recorded. Certificates (`certificates`, §13.7)
/// are requested here and issued by the office in the admin web.
class FirebaseStudentRepository implements IStudentRepository {
  FirebaseStudentRepository(this._session, this._links);
  final ParentSession _session;
  final LinkLauncher _links;

  static const _none = 'Not recorded';

  @override
  Stream<StudentProfile> watchProfile(String childId) {
    final student = _session.col('students').doc(childId).snapshots();
    final attendance = _session.col('par_attendance').where('studentId', isEqualTo: childId).snapshots();
    final results = _session.col('par_results').where('studentId', isEqualTo: childId).snapshots();
    // the bus card is optional: a missing or unreadable projection shows "not on a school bus", never an error
    final bus = _session
        .col('par_transport')
        .doc(childId)
        .snapshots()
        .map<Json?>((s) => s.data())
        .transform(StreamTransformer<Json?, Json?>.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
    // documents are optional too: none uploaded (no doc) or not readable yet shows the empty list
    final docs = _session
        .col('par_documents')
        .doc(childId)
        .snapshots()
        .map<Json?>((s) => s.data())
        .transform(StreamTransformer<Json?, Json?>.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
    return combineLatest<Object?>([student, attendance, results, bus, docs]).asyncMap((all) async {
      final d = (all[0] as DocumentSnapshot<Json>).data() ?? const <String, dynamic>{};
      final cid = '${d['classId'] ?? ''}';
      final cls = cid.isEmpty ? null : (await _session.col('classes').doc(cid).get()).data();
      final school = (await _session.col('school').doc('school').get()).data() ?? const {};
      var present = 0, absent = 0, working = 0;
      for (final doc in (all[1] as QuerySnapshot<Json>).docs) {
        final days = doc.data()['days'];
        if (days is! Map) continue;
        for (final c in days.values) {
          working++;
          if (c == 'P' || c == 'L') present++;
          if (c == 'A') absent++;
        }
      }
      final papers = (all[2] as QuerySnapshot<Json>).docs.map((p) => p.data()).toList();
      final got = papers.fold<double>(0, (a, p) => a + ((p['obtained'] as num?)?.toDouble() ?? 0));
      final max = papers.fold<double>(0, (a, p) => a + ((p['max'] as num?)?.toDouble() ?? 0));
      final cgpa = max == 0 ? null : double.parse((got / max * 10).toStringAsFixed(1));
      final guardian = GuardianContact(
        name: '${d['guardian'] ?? _session.user['name'] ?? ''}',
        relation: '${d['relation'] ?? 'Parent'}',
        occupation: '',
        phone: '${d['phone'] ?? ''}',
        email: '${d['guardianEmail'] ?? d['email'] ?? ''}',
        primary: true,
      );
      return StudentProfile(
        child: Child(
          id: childId,
          name: '${d['name'] ?? ''}',
          grade: '${d['grade'] ?? ''}',
          section: '${d['section'] ?? ''}',
          rollNo: (d['roll'] as num?)?.toInt() ?? 0,
          admissionNo: '${d['grn'] ?? ''}',
          classTeacher: '${cls?['classTeacher'] ?? ''}',
        ),
        academicYear: '${school['academicYear'] ?? ''}',
        dob: parseDay(d['dob']) ?? DateTime(2000),
        gender: '${d['gender'] ?? ''}',
        admissionDate: parseDay(d['admissionDate']) ?? parseTime(d['createdAt']) ?? DateTime.now(),
        house: '${d['house'] ?? ''}',
        houseRole: '',
        present: present,
        absent: absent,
        workingDays: working,
        attendancePercent: working == 0 ? 0 : present / working * 100,
        cgpa: cgpa,
        cgpaTag: cgpa == null ? 'No results yet' : 'Published results',
        evaluation: cgpa == null ? '' : '${papers.length} subject${papers.length == 1 ? '' : 's'} published',
        meritPoints: 0,
        meritTag: '',
        honors: const [],
        guardians: [guardian],
        address: '${d['address'] ?? ''}',
        addressVerified: false,
        transport: transportOf(all[3] as Json?),
        medical: MedicalInfo(
          bloodGroup: '${d['bloodGroup'] ?? ''}',
          allergies: _none,
          conditions: _none,
          medications: _none,
          doctor: '',
          doctorPhone: '',
          heightCm: 0,
          weightKg: 0,
          lastCheckup: DateTime.now(),
        ),
        emergency: EmergencyContact(name: guardian.name, relation: guardian.relation, phone: guardian.phone),
        documents: documentsOf(all[4] as Json?),
      );
    });
  }

  /// `par_documents/{childId}.docs` as the profile's documents (types the app does not know are kept, labelled by the server).
  static List<StudentDocument> documentsOf(Json? d) => [
    for (final x in (d?['docs'] as List? ?? const []))
      if (x is Map && '${x['path'] ?? ''}'.isNotEmpty && x['type'] != 'caste')
        StudentDocument(
          id: '${x['type'] ?? ''}',
          label: '${x['label'] ?? x['type'] ?? 'Document'}',
          fileName: '${x['name'] ?? ''}',
          verified: x['status'] == 'verified',
          path: '${x['path']}',
        ),
  ];

  @override
  Future<void> openDocument({required String childId, required StudentDocument document}) async {
    if (document.path.isEmpty) throw AppException(message: 'This document is not available yet.');
    final String url;
    try {
      url = await FirebaseStorage.instance.ref(document.path).getDownloadURL();
    } on FirebaseException {
      throw AppException(message: 'Could not open ${document.label}. Try again, or ask the school office.');
    }
    if (!await _links.open(url)) throw AppException(message: 'No app on this phone can open ${document.label}.');
  }

  @override
  Stream<List<Certificate>> watchCertificates(String childId) => _session
      .whenReady(() => _session.col('certificates').where('studentId', isEqualTo: childId).snapshots())
      .map((q) => [for (final d in q.docs) certificateFromDoc(d.id, d.data(), childId)]..sort((a, b) => b.issuedOn.compareTo(a.issuedOn)));

  /// Opens the signed PDF when the office attached one; otherwise the signed copy is collected at the office.
  @override
  Future<Certificate> recordDownload({required String childId, required String certificateId}) async {
    final ref = _session.col('certificates').doc(certificateId);
    final d = (await ref.get()).data();
    if (d == null || d['studentId'] != childId || d['status'] != 'Issued') {
      throw AppException(
        message: d?['status'] == 'Revoked'
            ? 'This certificate has been revoked. Contact the school office.'
            : 'This certificate is still being prepared.',
      );
    }
    final url = d['schemaVersion'] == 2 && '${d['pdfPath'] ?? ''}'.isNotEmpty
        ? await _certificateLink(certificateId)
        : '${d['fileUrl'] ?? ''}';
    if (url.isEmpty) {
      throw AppException(
        message: 'The signed copy${d['refNo'] == null ? '' : ' (ref ${d['refNo']})'} is ready to collect from the school office.',
      );
    }
    await _links.open(_reachable(url));
    final at = nowUtc();
    try {
      await ref.update({'downloadedAt': at, 'updatedAt': at, 'updatedBy': _session.uid});
    } catch (_) {
      // opening the file is what matters; the "downloaded" mark is a convenience
    }
    return certificateFromDoc(certificateId, {...d, 'downloadedAt': at}, childId);
  }

  /// Test builds on a phone reach the emulators over Wi-Fi: a Storage emulator link made on the computer says localhost.
  static String _reachable(String url) => AppConfig.useEmulator ? url.replaceFirst('://localhost:', '://${AppConfig.emulatorHost}:') : url;

  Future<String> _certificateLink(String certificateId) async {
    final token = await _session.auth.currentUser?.getIdToken();
    if (token == null) throw AppException(message: 'Sign in to download the certificate.');
    final project = _session.auth.app.options.projectId;
    var host = AppConfig.emulatorHost;
    if (!kIsWeb &&
        defaultTargetPlatform == TargetPlatform.android &&
        !AppConfig.emulatorUsb &&
        (host == 'localhost' || host == '127.0.0.1'))
      host = '10.0.2.2';
    final endpoint = AppConfig.useEmulator
        ? Uri(scheme: 'http', host: host, port: 5001, path: '/$project/asia-south1/downloadCertificate')
        : Uri.https('asia-south1-$project.cloudfunctions.net', '/downloadCertificate');
    final response = await http
        .post(
          endpoint,
          headers: {'Authorization': 'Bearer $token', 'Content-Type': 'application/json'},
          body: jsonEncode({
            'data': {'schoolId': _session.schoolId, 'certificateId': certificateId, 'format': 'url'},
          }),
        )
        .timeout(const Duration(seconds: 45));
    final body = jsonDecode(response.body) as Map, result = body['result'] as Map?;
    if (response.statusCode != 200 || result?['url'] is! String)
      throw AppException(message: '${(body['error'] as Map?)?['message'] ?? 'Could not open the certificate. Try again.'}');
    final link = result!['url'] as String;
    return AppConfig.useEmulator ? link.replaceFirst('://127.0.0.1:', '://$host:').replaceFirst('://localhost:', '://$host:') : link;
  }

  @override
  Future<Certificate> requestCertificate({required String childId, required CertificateRequestType type, required String purpose}) async {
    final child = await _session.student(childId);
    final now = nowUtc();
    final data = <String, dynamic>{
      'studentId': childId,
      'classId': '${child['classId'] ?? ''}',
      'studentName': '${child['name'] ?? ''}',
      'grn': '${child['grn'] ?? ''}',
      'type': type.name,
      'title': type.label,
      'category': type.category.name,
      'purpose': purpose.trim(),
      'status': 'Requested',
      'requestedBy': '${_session.user['name'] ?? _session.user['email'] ?? ''}',
      'requestedAt': now,
      'parentUid': _session.uid,
      'updatedAt': now,
      'updatedBy': _session.uid,
    };
    final ref = await _session.col('certificates').add(data);
    return certificateFromDoc(ref.id, data, childId);
  }

  /// `par_transport/{studentId}` -> the profile's transport card (bus, route, stop and crew).
  static TransportInfo transportOf(Json? d) {
    if (d == null) return const TransportInfo.none();
    Json person(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
    final driver = person(d['driver']), attendant = person(d['attendant']);
    final bus = '${d['bus'] ?? ''}'.trim().replaceFirst(RegExp(r'^bus\s*#?\s*', caseSensitive: false), '');
    final busNo = bus.isEmpty ? '${d['busId'] ?? ''}' : bus;
    return TransportInfo(
      busNo: busNo.isEmpty ? '' : 'Bus #$busNo',
      route: '${d['routeName'] ?? ''}'.trim(),
      stopName: '${d['stop'] ?? ''}'.trim(),
      stopAddress: '',
      driver: '${driver['name'] ?? ''}'.trim(),
      driverPhone: '${driver['phone'] ?? ''}'.trim(),
      supervisorPhone: '${attendant['phone'] ?? ''}'.trim(),
      attendant: '${attendant['name'] ?? ''}'.trim(),
      statusOnly: true,
    );
  }

  static CertificateCategory categoryOf(Object? v) =>
      CertificateCategory.values.where((c) => c.name == '$v').firstOrNull ?? CertificateCategory.bonafide;

  static Certificate certificateFromDoc(String id, Json d, String childId) {
    final school = d['schoolSnapshot'], recipient = d['recipientSnapshot'];
    final revoked = d['status'] == 'Revoked';
    final rejected = d['status'] == 'Rejected';
    final requested = d['status'] != 'Issued' && !revoked && !rejected;
    final hasFile = '${d['fileUrl'] ?? ''}'.isNotEmpty || '${d['pdfPath'] ?? ''}'.isNotEmpty;
    return Certificate(
      id: id,
      childId: childId,
      title: '${d['title'] ?? 'Certificate'}',
      category: categoryOf(d['category']),
      issuer: '${d['issuer'] ?? 'School office'}',
      summary: rejected
          ? 'Request rejected. ${d['rejectReason'] ?? d['rejectionReason'] ?? d['reason'] ?? 'Contact the school office.'}'
          : revoked
          ? 'This certificate is no longer valid. Contact the school office.'
          : requested
          ? 'Requested${'${d['purpose'] ?? ''}'.isEmpty ? '' : ' for ${d['purpose']}'}. The office will notify you when it is ready.'
          : ['${d['note'] ?? ''}', hasFile ? '' : 'Collect the signed copy from the school office.'].where((s) => s.isNotEmpty).join(' '),
      issuedOn: (requested ? parseTime(d['requestedAt']) : parseDay(d['issuedOn'])) ?? parseTime(d['updatedAt']) ?? DateTime.now(),
      tags: [
        if (rejected) 'Rejected' else if (revoked) 'Revoked' else if (requested) '${d['status'] ?? 'Requested'}' else 'Issued',
        if ('${d['refNo'] ?? ''}'.isNotEmpty) '${d['refNo']}',
      ],
      size: hasFile
          ? d['schemaVersion'] == 2 && d['signed'] != true
                ? 'School copy'
                : 'Signed copy'
          : '',
      signature: rejected
          ? 'Rejected'
          : revoked
          ? 'Revoked'
          : requested
          ? 'Pending'
          : '${d['schemaVersion'] == 2 ? 'Authorised' : 'Signed'} by ${d['issuer'] ?? 'the school'}',
      refNo: '${d['refNo'] ?? ''}'.isEmpty ? null : '${d['refNo']}',
      validTill: parseDay(d['validTill']),
      downloadedAt: parseTime(d['downloadedAt']),
      requested: requested,
      revoked: revoked,
      status: '${d['status'] ?? 'Issued'}',
      schoolName: school is Map ? '${school['name'] ?? ''}' : '',
      recipientName: recipient is Map ? '${recipient['name'] ?? ''}' : '${d['studentName'] ?? ''}',
      purpose: '${d['purpose'] ?? ''}'.isEmpty ? null : '${d['purpose']}',
    );
  }
}
