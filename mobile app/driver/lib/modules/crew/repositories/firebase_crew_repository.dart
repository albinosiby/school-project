import 'package:school_sync/school_sync.dart';
import 'dart:async';
import '../../../utils/services/firebase/crew_session.dart';
import '../models/crew_models.dart';
import 'crew_repository_interface.dart';

/// `tr_crew/{me}`, `tr_buses/{me.busId}` and the other crew member of that bus (contract 14.1, 14.2).
class FirebaseCrewRepository implements ICrewRepository {
  FirebaseCrewRepository(this._session, {Future<void> Function()? buildStaffCard}) : _buildStaffCard = buildStaffCard; // ignore: prefer_initializing_formals
  final CrewSession _session;

  /// Asks the server to build `staff_self` when it is missing (getMobileSchoolContext with refreshAttendance).
  final Future<void> Function()? _buildStaffCard;
  var _askedForCard = false;

  /// `tr_crew/{me}` with the office's Staff & HR details merged in (`staff_self/{staffId}`).
  Stream<CrewMember> _watchMeWithHr() {
    final self = _session.staffSelfDoc, photoDoc = _session.staffPhotoDoc;
    if (self == null || photoDoc == null) return _session.watchMe();
    // fresh listeners per crew-record change (Firestore snapshot streams are single-subscription)
    Stream<Map<String, dynamic>?> card() => self.snapshots().map((s) {
          if (!s.exists && !_askedForCard && _buildStaffCard != null) {
            _askedForCard = true;
            _buildStaffCard().catchError((_) {}); // best effort: the snapshot listener picks the card up when it lands
          }
          return s.data();
        }).transform(StreamTransformer<Map<String, dynamic>?, Map<String, dynamic>?>.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
    Stream<String?> photo() => photoDoc
        .snapshots()
        .map<String?>((s) => s.data()?['image'] as String?)
        .transform(StreamTransformer<String?, String?>.fromHandlers(handleError: (_, _, sink) => sink.add(null)));
    // the crew record shows at once; the HR card and the photo fill in as they arrive (no card / photo: crew record alone)
    return switchSchoolStream(
      _session.watchMe(),
      (me) => switchSchoolStream(card().transform(_startWith<Map<String, dynamic>?>(null)), (c) {
        final merged = me.withStaffCard(c);
        return photo().map(merged.withPhoto).transform(_startWith(merged));
      }),
    );
  }

  @override
  Stream<CrewContext> watchContext() => _session.whenReady(
    () => switchSchoolStream(_watchMeWithHr(), (me) {
      final busId = me.busId ?? '';
      final school = _session.col('school').doc('school').snapshots().map((s) => '${s.data()?['name'] ?? ''}');
      if (busId.isEmpty) return school.map((name) => CrewContext(me: me, schoolName: name));
      final bus =
          _combine3(
            _session.col('tr_buses').doc(busId).snapshots(),
            _session.col('students').where('busId', isEqualTo: busId).snapshots(),
            Stream.value(0),
          ).map(
            (v) => v.$1.data() == null
                ? null
                : Bus.fromJson({...v.$1.data()!, 'studentCount': v.$2.docs.where((d) => d.data()['deleted'] != true).length}, id: v.$1.id),
          );
      final partner = _session.col('tr_crew').where('busId', isEqualTo: busId).snapshots().map((q) {
        for (final d in q.docs) {
          if (d.id != me.id) return CrewMember.fromJson(d.data(), id: d.id);
        }
        return null;
      });
      return _combine3(bus, partner, school).map((v) => CrewContext(me: me, bus: v.$1, partner: v.$2, schoolName: v.$3));
    }),
  );

  @override
  Future<void> updateProfile({String? phone, String? address, String? emergencyName, String? emergencyPhone}) => _session.crewDoc.update({
    'phone': ?phone,
    'address': ?address,
    'emergencyName': ?emergencyName,
    'emergencyPhone': ?emergencyPhone,
    'updatedAt': nowUtc(),
    'updatedBy': _session.uid,
  });
}

/// Emits [first] at once, then the stream's own values (so the crew record shows before the HR card arrives).
StreamTransformer<T, T> _startWith<T>(T first) => StreamTransformer.fromBind((s) async* {
  yield first;
  yield* s;
});

/// Latest value of three streams, emitted whenever one changes (after each has emitted once).
Stream<(A, B, C)> _combine3<A, B, C>(Stream<A> a, Stream<B> b, Stream<C> c) {
  late StreamController<(A, B, C)> out;
  final subs = <StreamSubscription<void>>[];
  A? va;
  B? vb;
  C? vc;
  var sa = false, sb = false, sc = false;
  void push() {
    if (sa && sb && sc) out.add((va as A, vb as B, vc as C));
  }

  out = StreamController(
    onListen: () {
      subs.add(
        a.listen((v) {
          va = v;
          sa = true;
          push();
        }, onError: out.addError),
      );
      subs.add(
        b.listen((v) {
          vb = v;
          sb = true;
          push();
        }, onError: out.addError),
      );
      subs.add(
        c.listen((v) {
          vc = v;
          sc = true;
          push();
        }, onError: out.addError),
      );
    },
    onCancel: () async {
      for (final s in subs) {
        await s.cancel();
      }
    },
  );
  return out.stream;
}
