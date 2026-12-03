import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../../constants/app_constants.dart';
import '../../../modules/auth/models/auth_models.dart';
import '../../../modules/crew/models/crew_models.dart';
import '../../exceptions/app_exception.dart';

typedef Json = Map<String, dynamic>;

/// The signed-in driver's school, crew id and bus (data contract 14.1).
///
/// `users/{uid}` holds `schoolId`, `role` and `crewId`; the bus comes from `tr_crew/{crewId}.busId`, which the admin web
/// changes when the crew member is allotted to another bus. Repositories read everything through here.
///
/// Firestore's offline cache makes every read cache-first: a snapshot listener gets the cached copy at once and the
/// server copy when it arrives (stale-while-revalidate without a separate cache).
class CrewSession {
  CrewSession({FirebaseFirestore? db, FirebaseAuth? auth})
      : db = db ?? FirebaseFirestore.instance,
        auth = auth ?? FirebaseAuth.instance;
  final FirebaseFirestore db;
  final FirebaseAuth auth;

  CrewUser? _user;
  CrewMember? _me;
  var _ready = Completer<void>();

  /// Completes once the signed-in crew member's `users` doc is loaded.
  Future<void> get ready => _ready.future;

  /// [build] once the session is ready (for streams that start before sign-in ends).
  Stream<T> whenReady<T>(Stream<T> Function() build) =>
      _user != null ? build() : Stream.fromFuture(ready).asyncExpand((_) => build());

  String get uid => auth.currentUser?.uid ?? '';
  CrewUser? get user => _user;
  String get schoolId => _user?.schoolId ?? '';
  String get crewId => _user?.crewId ?? '';
  String _staffId = '';

  /// The Staff & HR record of this login (`users.staffId`); empty for older crew-only logins.
  String get staffId => _staffId;
  CrewRole get role => _user?.role ?? CrewRole.driver;
  CrewMember? get me => _me;
  String get busId => _me?.busId ?? '';

  DocumentReference<Json> get userDoc => db.collection('users').doc(uid);
  DocumentReference<Json> get schoolDoc => db.collection('schools').doc(schoolId);
  CollectionReference<Json> col(String name) => schoolDoc.collection(name);
  DocumentReference<Json> get crewDoc => col('tr_crew').doc(crewId);

  /// Own HR card, built by the server from Staff & HR (functions/staffSelf.js); crew may read only their own.
  DocumentReference<Json>? get staffSelfDoc => staffId.isEmpty ? null : col('staff_self').doc(staffId);

  /// Own profile photo uploaded by the office in Staff & HR (`image`: a small JPEG data URL).
  DocumentReference<Json>? get staffPhotoDoc => staffId.isEmpty ? null : col('staff_hr_photos').doc(staffId);

  /// Loads `users/{uid}` and `tr_crew/{crewId}`; throws when the login is not a driver login (a bus helper gets
  /// [AppConstants.helperUsesStaffApp]). With [schoolId] (the school picked on sign-in) the login must belong to it,
  /// otherwise [AppConstants.notAtSchool] names [schoolName]; a restored session passes neither.
  Future<CrewUser> load({String? schoolId, String schoolName = ''}) async {
    if (uid.isEmpty) throw AppException(message: 'Not signed in.', statusCode: 401);
    final snap = await userDoc.get();
    final d = snap.data();
    final role = '${d?['role'] ?? ''}';
    if (d == null || '${d['schoolId'] ?? ''}'.isEmpty) {
      throw AppException(message: 'This account is not linked to a school. Ask the transport office to create your login.', statusCode: 403);
    }
    if (schoolId != null && '${d['schoolId']}' != schoolId) {
      throw AppException(message: AppConstants.notAtSchool(schoolName.isEmpty ? 'this school' : schoolName), statusCode: 403);
    }
    if (role == 'attendant') {
      // bus helpers moved to the Edvio Staff app; the caller signs the login out
      throw AppException(message: AppConstants.helperUsesStaffApp, statusCode: 403);
    }
    if (role != 'driver') {
      throw AppException(message: 'This app is for school bus drivers. This account is registered as ${role.isEmpty ? 'another role' : role}.', statusCode: 403);
    }
    final crewId = '${d['crewId'] ?? ''}';
    _staffId = '${d['staffId'] ?? ''}';
    if (crewId.isEmpty) {
      throw AppException(message: 'Your login has no crew profile yet. Ask the transport office to complete it.', statusCode: 403);
    }
    _user = CrewUser(
      uid: uid,
      email: '${d['email'] ?? auth.currentUser?.email ?? ''}',
      name: '${d['name'] ?? ''}',
      schoolId: '${d['schoolId']}',
      crewId: crewId,
      role: CrewRoleX.parse(role),
    );
    final crew = await crewDoc.get();
    final c = crew.data();
    if (c != null) _me = CrewMember.fromJson(c, id: crewId);
    if (!_ready.isCompleted) _ready.complete();
    return _user!;
  }

  /// `tr_crew/{crewId}` as it changes (bus allotment, status).
  Stream<CrewMember> watchMe() => crewDoc.snapshots().map((s) {
        final d = s.data();
        if (d == null) throw AppException(message: 'Your crew profile was removed. Contact the transport office.', statusCode: 403);
        return _me = CrewMember.fromJson(d, id: crewId);
      });

  void clear() {
    _staffId = '';
    _user = null;
    _me = null;
    if (_ready.isCompleted) _ready = Completer<void>();
  }
}

/// Now as a UTC ISO string, the format every app writes (`2026-10-27T04:25:00.000Z`).
String nowUtc() => DateTime.now().toUtc().toIso8601String();

String isoDay(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

String isoMonth(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}';

String hhmm(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';
