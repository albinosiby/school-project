import 'package:driver_app/constants/app_constants.dart';
import 'package:driver_app/modules/attendance/models/attendance_models.dart';
import 'package:driver_app/modules/attendance/repositories/firebase_attendance_repository.dart';
import 'package:driver_app/modules/auth/repositories/firebase_auth_repository.dart';
import 'package:driver_app/modules/crew/models/crew_models.dart';
import 'package:driver_app/modules/crew/repositories/firebase_crew_repository.dart';
import 'package:driver_app/modules/crew_attendance/repositories/firebase_crew_attendance_repository.dart';
import 'package:driver_app/modules/leave/repositories/firebase_leave_repository.dart';
import 'package:driver_app/modules/notices/repositories/firebase_notice_repository.dart';
import 'package:driver_app/modules/students/repositories/firebase_student_repository.dart';
import 'package:driver_app/modules/trips/models/trip_models.dart';
import 'package:driver_app/modules/trips/repositories/firebase_trip_repository.dart';
import 'package:driver_app/utils/exceptions/app_exception.dart';
import 'package:driver_app/utils/services/firebase/crew_session.dart';
import 'package:fake_cloud_firestore/fake_cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart' show FirebaseAuthException;
import 'package:firebase_auth_mocks/firebase_auth_mocks.dart';
import 'package:flutter_test/flutter_test.dart';

/// The fake's snapshot stream can replay a snapshot queued before the last write; the real SDK applies local writes to
/// the cache first. Take the value the stream settles on.
Future<T> latest<T>(Stream<T> s) async {
  late T v;
  final sub = s.listen((e) => v = e);
  await Future<void>.delayed(const Duration(milliseconds: 50));
  await sub.cancel();
  return v;
}

/// Firestore repositories against an in-memory Firestore laid out as in data contract section 14.
void main() {
  late FakeFirebaseFirestore db;
  late CrewSession session;
  const sid = 'sch_1', uid = 'uid_d1', crewId = 'crw_001', busId = 'bus_01';
  final today = isoDay(DateTime.now());

  Future<void> put(String col, String id, Map<String, dynamic> data) => db.doc('schools/$sid/$col/$id').set(data);

  setUp(() async {
    db = FakeFirebaseFirestore();
    session = CrewSession(db: db, auth: MockFirebaseAuth(signedIn: true, mockUser: MockUser(uid: uid, email: 'rajesh@school.edu')));
    await db.doc('users/$uid').set({'schoolId': sid, 'role': 'driver', 'crewId': crewId, 'email': 'rajesh@school.edu', 'name': 'Rajesh Kumar'});
    await put('school', 'school', {'name': 'Greenfield (test)'});
    await put('tr_crew', crewId, {'name': 'Rajesh Kumar', 'role': 'driver', 'empId': 'TR-1004', 'phone': '+91 1', 'email': 'rajesh@school.edu', 'busId': busId, 'bus': 'Bus 14'});
    await put('tr_crew', 'crw_002', {'name': 'Sunita Devi', 'role': 'attendant', 'busId': busId, 'bus': 'Bus 14', 'phone': '+91 2'});
    await put('tr_crew', 'crw_003', {'name': 'Other', 'role': 'driver', 'busId': 'bus_02'});
    await put('tr_buses', busId, {
      'number': '14', 'regNo': 'DL-01-AB-4092', 'capacity': 42, 'routeName': 'Route 4B', 'driverId': crewId, 'driver': 'Rajesh Kumar',
      'attendantId': 'crw_002', 'attendant': 'Sunita Devi', 'stops': [{'id': 'stp_01', 'name': 'Sector 14 Market', 'pickupTime': '06:45', 'dropTime': '15:40'}], 'studentCount': 2,
    });
    await put('students', 'stu_101', {'name': 'Aarav Sharma', 'grade': '10', 'section': 'B', 'roll': 18, 'guardian': 'Mr. Rahul Sharma', 'phone': '+91 98100 00001', 'busId': busId, 'busStopId': 'stp_01', 'busStop': 'Sector 14 Market'});
    await put('students', 'stu_102', {'name': 'Ananya Patel', 'grade': '10', 'section': 'B', 'roll': 2, 'guardian': 'Mrs. Nisha Patel', 'phone': '+91 98100 00002', 'busId': busId, 'busStopId': 'stp_01', 'busStop': 'Sector 14 Market'});
    await put('students', 'stu_201', {'name': 'Other Bus', 'busId': 'bus_02'});
    await put('tr_settings', 'policy', {'checkInBy': '06:30'});
    await session.load();
  });

  test('session: a login that is not a crew login is refused', () async {
    await db.doc('users/$uid').update({'role': 'teacher'});
    expect(session.load(), throwsA(isA<AppException>()));
    await db.doc('users/$uid').update({'role': 'driver', 'crewId': ''});
    expect(session.load(), throwsA(isA<AppException>()));
  });

  test('session: a bus helper (attendant) login is refused with the Edvio Staff message', () async {
    await db.doc('users/$uid').update({'role': 'attendant', 'crewId': 'crw_002'});
    await expectLater(
      session.load(),
      throwsA(isA<AppException>().having((e) => e.message, 'message', AppConstants.helperUsesStaffApp).having((e) => e.statusCode, 'statusCode', 403)),
    );
  });

  test('sign-in: a bus helper is signed out again and told to use Edvio Staff', () async {
    final auth = MockFirebaseAuth(mockUser: MockUser(uid: 'uid_h1', email: 'sunita@school.edu'));
    await db.doc('users/uid_h1').set({'schoolId': sid, 'role': 'attendant', 'crewId': 'crw_002', 'email': 'sunita@school.edu', 'name': 'Sunita Devi'});
    final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth));
    await expectLater(
      repo.signIn('sunita@school.edu', 'secret123', schoolId: sid, schoolName: 'Greenfield (test)'),
      throwsA(isA<AppException>().having((e) => e.message, 'message', AppConstants.helperUsesStaffApp)),
    );
    expect(auth.currentUser, isNull);
  });

  test('session: the login must belong to the school picked on sign-in; a restored session is not checked', () async {
    session.clear();
    await expectLater(
      session.load(schoolId: 'sch_other', schoolName: 'Other School'),
      throwsA(isA<AppException>().having((e) => e.message, 'message', AppConstants.notAtSchool('Other School')).having((e) => e.statusCode, 'statusCode', 403)),
    );
    expect(session.user, isNull);
    expect((await session.load(schoolId: sid, schoolName: 'Greenfield (test)')).schoolId, sid);
    session.clear();
    expect((await session.load()).schoolId, sid, reason: 'restore passes no school');
  });

  test('sign-in: a driver of another school is signed out again and told to pick the right school', () async {
    final auth = MockFirebaseAuth(mockUser: MockUser(uid: 'uid_d9', email: 'other@school.edu'));
    await db.doc('users/uid_d9').set({'schoolId': 'sch_other', 'role': 'driver', 'crewId': 'crw_009', 'email': 'other@school.edu', 'name': 'Other Driver'});
    final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth));
    await expectLater(
      repo.signIn('other@school.edu', 'secret123', schoolId: sid, schoolName: 'Greenfield (test)'),
      throwsA(isA<AppException>().having((e) => e.message, 'message', AppConstants.notAtSchool('Greenfield (test)'))),
    );
    expect(auth.currentUser, isNull);
  });

  test('sign-in: the right school signs the driver in', () async {
    final auth = MockFirebaseAuth(mockUser: MockUser(uid: uid, email: 'rajesh@school.edu'));
    final repo = FirebaseAuthRepository(CrewSession(db: db, auth: auth));
    final u = await repo.signIn('rajesh@school.edu', 'secret123', schoolId: sid, schoolName: 'Greenfield (test)');
    expect(u.schoolId, sid);
    expect(u.role, CrewRole.driver);
    expect(auth.currentUser, isNotNull);
  });

  test('session: loads crew id, role and bus', () {
    expect(session.crewId, crewId);
    expect(session.role, CrewRole.driver);
    expect(session.busId, busId);
  });

  test('sign-in error codes become readable messages', () {
    expect(FirebaseAuthRepository.authMessage(FirebaseAuthException(code: 'invalid-credential')), 'Incorrect email or password.');
    expect(FirebaseAuthRepository.authMessage(FirebaseAuthException(code: 'network-request-failed')), contains('internet'));
  });

  test('crew context: me, my bus, my partner and the school', () async {
    final ctx = await FirebaseCrewRepository(session).watchContext().first;
    expect(ctx.me.name, 'Rajesh Kumar');
    expect(ctx.bus!.label, 'Bus 14');
    expect(ctx.bus!.stops.single.name, 'Sector 14 Market');
    expect(ctx.partner!.id, 'crw_002');
    expect(ctx.schoolName, 'Greenfield (test)');
  });

  test('crew context without a bus has no bus and no partner', () async {
    await db.doc('schools/$sid/tr_crew/$crewId').update({'busId': ''});
    final ctx = await FirebaseCrewRepository(session).watchContext().first;
    expect(ctx.bus, isNull);
    expect(ctx.partner, isNull);
  });

  test('profile update writes only the allowed fields with the stamp', () async {
    await FirebaseCrewRepository(session).updateProfile(phone: '+91 9', emergencyName: 'Meena');
    final d = (await db.doc('schools/$sid/tr_crew/$crewId').get()).data()!;
    expect(d['phone'], '+91 9');
    expect(d['emergencyName'], 'Meena');
    expect(d['updatedBy'], uid);
    expect(d['busId'], busId);
  });

  test('roster: only my bus, ordered by stop then roll', () async {
    final r = await FirebaseStudentRepository(session).watchRoster(busId).first;
    expect(r.map((s) => s.id), ['stu_102', 'stu_101']);
    expect(r.first.phone, '+91 98100 00002');
    expect(r.first.classLabel, 'Class 10-B');
  });

  test('trips: watching today creates both scheduled trips once, with the roster count and crew', () async {
    final repo = FirebaseTripRepository(session);
    final trips = await repo.watchDay(busId, today).first;
    expect(trips.map((t) => t.kind), [TripKind.pickup, TripKind.drop]);
    expect(trips.first.id, '${today}_${busId}_pickup');
    expect(trips.first.total, 2);
    expect(trips.first.driver, 'Rajesh Kumar');
    expect(trips.first.attendant, 'Sunita Devi');
    expect(trips.first.status, TripStatus.scheduled);
    final again = await repo.watchDay(busId, today).first;
    expect(again.length, 2);
    expect((await db.collection('schools/$sid/tr_trips').get()).docs.length, 2);
  });

  test('trips: checklist, start, end; ending a pickup marks boarded pupils dropped', () async {
    final repo = FirebaseTripRepository(session);
    final att = FirebaseAttendanceRepository(session);
    var trip = (await repo.watchDay(busId, today).first).first;
    expect(trip.needsChecklist, isTrue);
    await repo.saveChecklist(trip, const Checklist(brakes: true, lights: true, tyres: true, fuel: true, firstAid: true, cleanliness: true));
    trip = (await repo.watchDay(busId, today).first).first;
    expect(trip.checklist.complete, isTrue);
    await repo.startTrip(trip, odometer: 48210);
    trip = (await repo.watchDay(busId, today).first).first;
    expect(trip.isActive, isTrue);
    expect(trip.startedBy, crewId);
    expect(trip.odometerStart, 48210);

    await att.mark(trip, 'stu_101', MarkStatus.boarded, stopId: 'stp_01');
    await att.mark(trip, 'stu_102', MarkStatus.absent, stopId: 'stp_01');
    final a = await latest(att.watch(trip));
    expect(a.of('stu_101')!.status, MarkStatus.boarded);
    expect(a.of('stu_101')!.by, crewId);
    expect(a.of('stu_101')!.byName, 'Rajesh Kumar');
    expect(a.of('stu_102')!.status, MarkStatus.absent);
    trip = (await repo.watchDay(busId, today).first).first;
    expect((trip.boarded, trip.absent, trip.dropped), (1, 1, 0));
    final raw = (await db.doc('schools/$sid/tr_attendance/${trip.id}').get()).data()!;
    expect(raw['busId'], busId);
    expect(raw['kind'], 'pickup');
    expect(raw['total'], 2);
    expect(raw['boarded'], 1);

    await repo.endTrip(trip, odometer: 48230, note: 'Fog on the highway');
    trip = (await repo.watchDay(busId, today).first).first;
    expect(trip.isCompleted, isTrue);
    expect(trip.endedBy, crewId);
    expect(trip.note, 'Fog on the highway');
    expect((trip.boarded, trip.absent, trip.dropped), (0, 1, 1));
    final after = await latest(att.watch(trip));
    expect(after.of('stu_101')!.status, MarkStatus.dropped);
    expect(after.of('stu_102')!.status, MarkStatus.absent);
  });

  test('attendance: clearing a mark removes the key and recounts', () async {
    final repo = FirebaseTripRepository(session);
    final att = FirebaseAttendanceRepository(session);
    final trip = (await repo.watchDay(busId, today).first).first;
    await att.mark(trip, 'stu_101', MarkStatus.boarded);
    await att.mark(trip, 'stu_101', null);
    final a = await latest(att.watch(trip));
    expect(a.of('stu_101'), isNull);
    expect((await repo.watchDay(busId, today).first).first.boarded, 0);
  });

  test('attendance history of the bus, newest first', () async {
    await put('tr_attendance', '2026-10-01_${busId}_pickup', {'tripId': '2026-10-01_${busId}_pickup', 'busId': busId, 'date': '2026-10-01', 'kind': 'pickup', 'total': 1, 'marks': {'stu_101': {'status': 'dropped', 'at': '2026-10-01T01:30:00.000Z', 'by': 'crw_002'}}});
    await put('tr_attendance', '2026-10-02_${busId}_pickup', {'tripId': '2026-10-02_${busId}_pickup', 'busId': busId, 'date': '2026-10-02', 'kind': 'pickup', 'total': 1, 'marks': {'stu_101': {'status': 'absent', 'at': '2026-10-02T01:30:00.000Z', 'by': 'crw_002'}}});
    final h = await FirebaseAttendanceRepository(session).watchBusHistory(busId).first;
    expect(h.map((a) => a.date), ['2026-10-02', '2026-10-01']);
    expect(h.first.of('stu_101')!.status, MarkStatus.absent);
  });

  test('trip history excludes today\'s open trips and orders newest first', () async {
    await put('tr_trips', '2026-10-01_${busId}_pickup', {'busId': busId, 'date': '2026-10-01', 'kind': 'pickup', 'status': 'completed'});
    await put('tr_trips', '2026-10-02_${busId}_drop', {'busId': busId, 'date': '2026-10-02', 'kind': 'drop', 'status': 'completed'});
    final repo = FirebaseTripRepository(session);
    await repo.watchDay(busId, today).first; // creates today's scheduled trips
    final h = await repo.watchHistory(busId).first;
    expect(h.map((t) => t.date), ['2026-10-02', '2026-10-01']);
  });

  test('crew attendance: punch in (late after checkInBy), punch out, month listing', () async {
    final repo = FirebaseCrewAttendanceRepository(session);
    await repo.punchIn();
    expect(repo.punchIn(), throwsA(isA<AppException>()));
    final d = (await db.doc('schools/$sid/tr_crew_attendance/${today}_$crewId').get()).data()!;
    expect(d['crewId'], crewId);
    expect(d['role'], 'driver');
    expect(d['busId'], busId);
    expect(d['source'], 'app');
    expect(d['status'], (d['in'] as String).compareTo('06:30') > 0 ? 'Late' : 'Present');
    await repo.punchOut();
    final a = await repo.watch(today.substring(0, 7)).first;
    expect(a.today!.punchedOut, isTrue);
    expect(a.month.single.date, today);
    expect(a.checkInBy, '06:30');
  });

  test('crew attendance: punch out before punch in is refused', () {
    expect(FirebaseCrewAttendanceRepository(session).punchOut(), throwsA(isA<AppException>()));
  });

  test('leave: apply, list own only, withdraw', () async {
    await put('tr_crew_leaves', 'lv_other', {'crewId': 'crw_002', 'type': 'Sick', 'from': '2026-10-01', 'to': '2026-10-01', 'status': 'Pending', 'appliedAt': '2026-09-30T00:00:00.000Z'});
    final repo = FirebaseLeaveRepository(session);
    final l = await repo.apply(type: 'Casual', from: '2026-11-03', to: '2026-11-04', reason: 'Family');
    final d = (await db.doc('schools/$sid/tr_crew_leaves/${l.id}').get()).data()!;
    expect(d['crewId'], crewId);
    expect(d['status'], 'Pending');
    expect(d['days'], 2);
    expect(d['name'], 'Rajesh Kumar');
    expect(d['busId'], busId);
    final mine = await repo.watch().first;
    expect(mine.map((e) => e.id), [l.id]);
    expect(repo.apply(type: 'Casual', from: '2026-11-05', to: '2026-11-04', reason: 'x'), throwsA(isA<AppException>()));
    await repo.withdraw(l.id);
    expect(await repo.watch().first, isEmpty);
  });

  test('notices: published and addressed to the crew, pinned first', () async {
    await put('com_notices', 'n1', {'title': 'Draft', 'status': 'Draft', 'audience': 'Transport Routes'});
    await put('com_notices', 'n2', {'title': 'Teachers', 'status': 'Published', 'audience': 'Teachers only'});
    await put('com_notices', 'n3', {'title': 'Fog', 'status': 'Published', 'audience': 'Transport Routes', 'sentAt': '2026-10-30T00:00:00.000Z'});
    await put('com_notices', 'n4', {'title': 'Holiday', 'status': 'Published', 'audience': 'All School', 'sentAt': '2026-10-31T00:00:00.000Z', 'pinned': true});
    final n = await FirebaseNoticeRepository(session).watch().first;
    expect(n.map((e) => e.title), ['Holiday', 'Fog']);
  });

  test('profile: the office\'s Staff & HR card fills in the licence, employee id, joining date and contact details', () async {
    await db.doc('users/$uid').update({'staffId': 'stf_9'});
    session.clear();
    await session.load();
    await put('staff_self', 'stf_9', {
      'version': 2, 'empId': 'EMP-0042', 'joined': '2025-06-01', 'phone': '+91 99', 'bloodGroup': 'B+',
      'teaching': {'licenseNumber': 'KL-07-2020-1234', 'licenseExpiry': '2030-01-31'},
      'addresses': {'current': {'line1': '12 MG Road', 'city': 'Kochi', 'state': 'Kerala', 'pin': '682001'}},
      'emergency': {'name': 'Meena', 'relationship': 'Wife', 'mobile': '+91 88'},
    });
    var asked = 0;
    final ctx = await latest(FirebaseCrewRepository(session, buildStaffCard: () async => asked++).watchContext());
    final me = ctx.me;
    expect(me.empId, 'EMP-0042', reason: 'the official id, not the transport TR- code');
    expect([me.joined, me.licenseNo, me.licenseExpiry, me.bloodGroup], ['2025-06-01', 'KL-07-2020-1234', '2030-01-31', 'B+']);
    expect(me.phone, '+91 1', reason: 'the driver\'s own phone on tr_crew wins');
    expect(me.address, '12 MG Road, Kochi, Kerala, 682001');
    expect('${me.emergencyName} ${me.emergencyPhone}', 'Meena (Wife) +91 88');
    expect(asked, 0, reason: 'the card exists, so the server is not asked to build it');
  });

  test('profile: a missing HR card is requested from the server once; the crew record shows meanwhile', () async {
    await db.doc('users/$uid').update({'staffId': 'stf_9'});
    session.clear();
    await session.load();
    var asked = 0;
    final ctx = await latest(FirebaseCrewRepository(session, buildStaffCard: () async => asked++).watchContext());
    expect(ctx.me.empId, 'TR-1004');
    expect(asked, 1);
  });

  test('profile: the office\'s Staff & HR photo is shown', () async {
    await db.doc('users/$uid').update({'staffId': 'stf_9'});
    session.clear();
    await session.load();
    await put('staff_self', 'stf_9', {'version': 2, 'empId': 'EMP-0042'});
    await put('staff_hr_photos', 'stf_9', {'image': 'data:image/jpeg;base64,/9j/AA=='});
    final ctx = await latest(FirebaseCrewRepository(session).watchContext());
    expect(ctx.me.photo, 'data:image/jpeg;base64,/9j/AA==');
    expect(ctx.me.empId, 'EMP-0042');
  });

  group('role timing from the staff_self card (version 3)', () {
    Future<void> withCard(Map<String, dynamic> card) async {
      await db.doc('users/$uid').update({'staffId': 'stf_9'});
      session.clear();
      await session.load();
      await put('staff_self', 'stf_9', {'version': 3, ...card});
    }

    Future<Map<String, dynamic>> todayDoc() async => (await db.doc('schools/$sid/tr_crew_attendance/${today}_$crewId').get()).data()!;

    test('check-in is late after the role\'s timing.checkIn, which is the shown deadline', () async {
      await withCard({'timing': {'checkIn': '00:00', 'checkOut': ''}});
      final repo = FirebaseCrewAttendanceRepository(session);
      await repo.punchIn();
      final d = await todayDoc();
      expect(d['status'], (d['in'] as String).compareTo('00:00') > 0 ? 'Late' : 'Present');
      expect((await latest(repo.watch(today.substring(0, 7)))).checkInBy, '00:00');
    });

    test('an empty role timing falls back to tr_settings/policy.checkInBy', () async {
      await withCard({'timing': {'checkIn': '', 'checkOut': ''}});
      await put('tr_settings', 'policy', {'checkInBy': '23:59'});
      final repo = FirebaseCrewAttendanceRepository(session);
      await repo.punchIn();
      final d = await todayDoc();
      expect(d['status'], (d['in'] as String).compareTo('23:59') > 0 ? 'Late' : 'Present');
      final a = await latest(repo.watch(today.substring(0, 7)));
      expect(a.checkInBy, '23:59');
      expect(a.checkOutAt, '');
    });

    test('an older card without timing keeps the policy (default 06:30 when the policy has none)', () async {
      await withCard({'version': 2});
      await db.doc('schools/$sid/tr_settings/policy').delete();
      final repo = FirebaseCrewAttendanceRepository(session);
      await repo.punchIn();
      final d = await todayDoc();
      expect(d['status'], (d['in'] as String).compareTo(AppConstants.defaultCheckInBy) > 0 ? 'Late' : 'Present');
      expect((await latest(repo.watch(today.substring(0, 7)))).checkInBy, AppConstants.defaultCheckInBy);
    });

    test('check-out before timing.checkOut writes earlyOut: true', () async {
      await withCard({'timing': {'checkIn': '06:30', 'checkOut': '23:59'}});
      final repo = FirebaseCrewAttendanceRepository(session);
      await repo.punchIn();
      await repo.punchOut();
      final d = await todayDoc();
      expect(d['earlyOut'], (d['out'] as String).compareTo('23:59') < 0 ? isTrue : isNull);
      final a = await latest(repo.watch(today.substring(0, 7)));
      expect(a.today!.earlyOut, d['earlyOut'] == true);
      expect(a.checkOutAt, '23:59');
    });

    test('no earlyOut when the role has no check-out time', () async {
      await withCard({'timing': {'checkIn': '06:30', 'checkOut': ''}});
      final repo = FirebaseCrewAttendanceRepository(session);
      await repo.punchIn();
      await repo.punchOut();
      expect((await todayDoc()).containsKey('earlyOut'), isFalse);
    });

    test('profile: leave quota and salary come from the card', () async {
      await withCard({
        'leaveQuota': {'Casual': 12, 'Sick': 8},
        'salary': {'monthlyPaise': 1700000, 'asOf': '2026-12-01', 'lastIncrement': {'amountPaise': 200000, 'effectiveFrom': '2026-12-01'}},
      });
      final me = (await latest(FirebaseCrewRepository(session).watchContext())).me;
      expect(me.terms.leaveQuota, {'Casual': 12, 'Sick': 8});
      expect(me.terms.salary!.monthlyPaise, 1700000);
      expect(me.terms.salary!.lastIncrement!.amountPaise, 200000);
    });
  });
}
