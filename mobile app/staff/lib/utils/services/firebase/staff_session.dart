import 'dart:async';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../../../modules/auth/models/auth_models.dart';
import '../../../modules/crew/models/crew_models.dart';
import '../../../modules/institutions/models/institution.dart';
import '../../../modules/profile/models/profile_models.dart' show RoleSettings;
import '../../exceptions/app_exception.dart';
import '../../helpers/clock.dart';

export '../../helpers/clock.dart' show Clock, nowUtc, isoDay, isoMonth, hhmm;

typedef Json = Map<String, dynamic>;

/// The signed-in staff member's school and links (data contract sections 1 and 14.1).
///
/// `users/{uid}` holds `schoolId`, `role`, `staffId` / `staffRole` (office) and `crewId` (bus helper). A helper's bus
/// comes from `tr_crew/{crewId}.busId`, which the admin web changes when the helper is allotted to another bus.
/// Repositories read everything through here.
///
/// Firestore's offline cache makes every read cache-first: a snapshot listener gets the cached copy at once and the
/// server copy when it arrives (stale-while-revalidate without a separate cache).
class StaffSession {
  StaffSession({FirebaseFirestore? db, FirebaseAuth? auth})
    : db = db ?? FirebaseFirestore.instance,
      auth = auth ?? FirebaseAuth.instance;
  final FirebaseFirestore db;
  final FirebaseAuth auth;

  StaffUser? _user;
  CrewMember? _me;
  var _ready = Completer<void>();

  /// Completes once the signed-in member's `users` doc is loaded.
  Future<void> get ready => _ready.future;

  /// [build] once the session is ready (for streams that start before sign-in ends).
  Stream<T> whenReady<T>(Stream<T> Function() build) =>
      _user != null ? build() : Stream.fromFuture(ready).asyncExpand((_) => build());

  String get uid => auth.currentUser?.uid ?? '';
  StaffUser? get user => _user;
  String get schoolId => _user?.schoolId ?? '';
  String get staffId => _user?.staffId ?? '';
  String get crewId => _user?.crewId ?? '';
  String get name => _me?.name ?? _user?.name ?? '';

  /// The helper's `tr_crew` record (null for office staff).
  CrewMember? get me => _me;
  String get busId => _me?.busId ?? '';

  DocumentReference<Json> get userDoc => db.collection('users').doc(uid);
  DocumentReference<Json> get schoolDoc => db.collection('schools').doc(schoolId);
  CollectionReference<Json> col(String name) => schoolDoc.collection(name);
  DocumentReference<Json> get crewDoc => col('tr_crew').doc(crewId);

  /// Loads `users/{uid}` (and `tr_crew/{crewId}` for a helper); throws the refusal for any other kind of login.
  /// With [school] (the one picked on sign-in), the login must belong to it (`users/{uid}.schoolId`), otherwise the
  /// [otherSchoolRefusal] is thrown; a restored session passes none.
  Future<StaffUser> load({Institution? school}) async {
    if (uid.isEmpty) throw AppException(message: 'Not signed in.', statusCode: 401);
    final snap = await userDoc.get();
    final user = StaffUser.fromUserDoc(uid, snap.data(), email: auth.currentUser?.email ?? '');
    if (school != null && user.schoolId != school.id) {
      throw AppException(message: otherSchoolRefusal(school.name), statusCode: 403);
    }
    _user = user;
    if (user.isHelper) {
      final crew = await crewDoc.get();
      final c = crew.data();
      if (c != null) _me = CrewMember.fromJson(c, id: user.crewId);
    }
    if (!_ready.isCompleted) _ready.complete();
    return user;
  }

  /// `tr_crew/{crewId}` as it changes (bus allotment, status).
  Stream<CrewMember> watchMe() => crewDoc.snapshots().map((s) {
    final d = s.data();
    if (d == null) throw AppException(message: 'Your crew profile was removed. Contact the transport office.', statusCode: 403);
    return _me = CrewMember.fromJson(d, id: crewId);
  });

  /// Own role settings (check-in / check-out time, leave quota, salary) from `staff_self/{staffId}`; [RoleSettings.none]
  /// when there is no staffId (some bus helpers) or the card is missing or unreadable.
  Future<RoleSettings> roleSettings() async {
    if (staffId.isEmpty) return RoleSettings.none;
    try {
      return RoleSettings.fromCard((await col('staff_self').doc(staffId).get()).data());
    } catch (_) {
      return RoleSettings.none;
    }
  }

  /// [roleSettings] as it changes.
  Stream<RoleSettings> watchRoleSettings() => staffId.isEmpty
      ? Stream.value(RoleSettings.none)
      : col('staff_self').doc(staffId).snapshots().map((s) => RoleSettings.fromCard(s.data()))
          .transform(StreamTransformer<RoleSettings, RoleSettings>.fromHandlers(handleError: (_, _, sink) => sink.add(RoleSettings.none)));

  /// `updatedAt` / `updatedBy` of every write (contract section 2).
  Json stamp() => {'updatedAt': nowUtc(), 'updatedBy': uid};

  void clear() {
    _user = null;
    _me = null;
    if (_ready.isCompleted) _ready = Completer<void>();
  }
}

/// Latest value of several streams, emitted whenever one changes (after each has emitted once).
Stream<List<Object?>> combineLatestAll(List<Stream<Object?>> streams) {
  late StreamController<List<Object?>> out;
  final subs = <StreamSubscription<Object?>>[];
  final values = List<Object?>.filled(streams.length, null);
  final seen = List<bool>.filled(streams.length, false);
  out = StreamController(
    onListen: () {
      for (var i = 0; i < streams.length; i++) {
        subs.add(streams[i].listen((v) {
          values[i] = v;
          seen[i] = true;
          if (seen.every((s) => s)) out.add(List.of(values));
        }, onError: out.addError));
      }
    },
    onCancel: () async {
      for (final s in subs) {
        await s.cancel();
      }
    },
  );
  return out.stream;
}
