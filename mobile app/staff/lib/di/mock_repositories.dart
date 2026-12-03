import 'dart:async';
import '../constants/app_constants.dart';
import '../modules/auth/models/auth_models.dart';
import '../modules/auth/repositories/auth_repository_interface.dart';
import '../modules/bus_attendance/models/attendance_models.dart';
import '../modules/bus_attendance/repositories/attendance_repository_interface.dart';
import '../modules/crew/models/crew_models.dart';
import '../modules/crew/repositories/crew_repository_interface.dart';
import '../modules/crew_attendance/models/crew_attendance_models.dart';
import '../modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import '../modules/crew_leave/models/leave_models.dart';
import '../modules/crew_leave/repositories/leave_repository_interface.dart';
import '../modules/institutions/models/institution.dart';
import '../modules/notices/models/notice_models.dart';
import '../modules/notices/repositories/notice_repository_interface.dart';
import '../modules/notifications/models/notification_models.dart';
import '../modules/notifications/repositories/notification_repository_interface.dart';
import '../modules/profile/models/profile_models.dart';
import '../modules/profile/repositories/profile_repository_interface.dart';
import '../modules/staff_attendance/models/staff_attendance_models.dart';
import '../modules/staff_attendance/repositories/staff_attendance_repository_interface.dart';
import '../modules/staff_leave/models/staff_leave_models.dart';
import '../modules/staff_leave/repositories/staff_leave_repository_interface.dart';
import '../modules/students/models/student_models.dart';
import '../modules/students/repositories/firebase_student_repository.dart' show rosterOrder;
import '../modules/students/repositories/student_repository_interface.dart';
import '../modules/tasks/models/task_models.dart';
import '../modules/tasks/repositories/task_repository_interface.dart';
import '../modules/trips/models/trip_models.dart';
import '../modules/trips/repositories/trip_repository_interface.dart';
import '../utils/exceptions/app_exception.dart';
import '../utils/helpers/clock.dart';
import '../utils/services/cache_service.dart';
import '../utils/services/local_storage_service.dart';
import '../utils/services/mock_latency.dart';
import 'demo_data.dart';

/// Who is signed in on the local backend (shared by every mock repository).
class MockSession {
  MockSession(this.store);
  final DemoStore store;
  StaffUser? user;
  String get uid => user?.uid ?? '';
  String get staffId => user?.staffId ?? '';
  String get crewId => user?.crewId ?? '';
  CrewMember get me => store.crew[crewId]!;
  String get busId => me.busId ?? '';

  /// Own role settings from the demo `staff_self` card (none without a staffId or card).
  RoleSettings get role => staffId.isEmpty ? RoleSettings.none : RoleSettings.fromCard(store.staffSelf[staffId]);
}

class MockAuthRepository implements IAuthRepository {
  MockAuthRepository(this._session, this._storage);
  final MockSession _session;
  final LocalStorageService _storage;
  DemoStore get _store => _session.store;

  @override
  Future<StaffUser> signIn({required Institution school, required String email, required String password}) async {
    await MockLatency.wait();
    final entry = _store.users.entries.where((e) => '${e.value['email']}'.toLowerCase() == email.trim().toLowerCase()).firstOrNull;
    if (entry == null || password != DemoStore.password) throw AppException(message: 'Incorrect email or password.', statusCode: 401);
    // same role and school checks as the Firebase backend: other apps' logins and other schools' logins are refused
    final user = StaffUser.fromUserDoc(entry.key, entry.value);
    if (user.schoolId != school.id) throw AppException(message: otherSchoolRefusal(school.name), statusCode: 403);
    await _storage.setString(AppConstants.sessionKey, entry.key);
    return _session.user = user;
  }

  @override
  Future<StaffUser?> restore() async {
    final uid = _storage.getString(AppConstants.sessionKey);
    final doc = uid == null ? null : _store.users[uid];
    if (doc == null) return null;
    try {
      return _session.user = StaffUser.fromUserDoc(uid!, doc);
    } on AppException {
      await _storage.remove(AppConstants.sessionKey);
      return null;
    }
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    await MockLatency.wait();
    if (AuthValidators.email(email) != null) throw AppException(message: 'Enter a valid email address.');
  }

  @override
  Future<void> signOut() async {
    await _storage.remove(AppConstants.sessionKey);
    _session.user = null;
  }
}

class MockProfileRepository implements IProfileRepository {
  MockProfileRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;

  @override
  Stream<StaffProfile> watch() => cacheFirst(
    cache: _cache,
    key: 'profile:${_session.uid}',
    refreshOn: _session.store.changes,
    fetch: () async {
      await MockLatency.wait();
      final u = _session.user!;
      final p = u.isHelper
          ? StaffProfile.fromCrew(_session.me.toJson(), fallbackName: u.name, email: u.email, schoolName: DemoStore.schoolName)
          : StaffProfile.fromStaff(_session.store.staff[u.staffId], fallbackName: u.name, designation: u.designation, email: u.email, schoolName: DemoStore.schoolName);
      return p.withStaffCard(_session.store.staffSelf[u.staffId]); // the demo card carries only the role fields
    },
  );
}

class MockNoticeRepository implements INoticeRepository {
  MockNoticeRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;

  @override
  Stream<List<Notice>> watch() => cacheFirst(
    cache: _cache,
    key: 'notices:${_session.uid}',
    refreshOn: _session.store.changes,
    fetch: () async {
      await MockLatency.wait();
      final u = _session.user!;
      return _session.store.notices.where((n) => n.visibleTo(u.role, staffId: u.staffId)).toList()..sort(noticeOrder);
    },
  );
}

class MockNotificationRepository implements INotificationRepository {
  MockNotificationRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<List<StaffNotification>> watch() => cacheFirst(
    cache: _cache,
    key: 'notifications:${_session.uid}',
    refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      final rows = [
        for (final e in _store.notifications.entries)
          if (e.value['uid'] == _session.uid) StaffNotification.fromJson(e.value, id: e.key),
      ]..sort((a, b) => b.at.compareTo(a.at));
      return rows.take(50).toList();
    },
  );

  @override
  Future<void> markRead(String id) async {
    await MockLatency.wait();
    final cur = _store.notifications[id];
    if (cur == null || cur['uid'] != _session.uid) throw AppException(message: 'Notification not found.');
    _store.notifications[id] = {...cur, ...readPatch(uid: _session.uid, at: nowUtc())};
    _store.notify();
  }
}

class MockStaffAttendanceRepository implements IStaffAttendanceRepository {
  MockStaffAttendanceRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;
  String get _checkInBy => _session.role.checkInOr(LeavePolicy.fromJson(_store.leavePolicy).checkInBy);

  @override
  Stream<StaffAttendanceMonth> watch(String month) => cacheFirst(
    cache: _cache,
    key: 'staffatt:${_session.staffId}:$month',
    refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      final id = _session.staffId;
      final days = [for (final d in _store.staffDays.values) if (d['staffId'] == id && '${d['date']}'.startsWith(month)) StaffDay.fromJson(d)]
        ..sort((a, b) => b.date.compareTo(a.date));
      final today = _store.staffDays[StaffDay.idFor(isoDay(Clock.now()), id)];
      final regs = [
        for (final e in _store.regularizations.entries)
          if (e.value['staffId'] == id) Regularization.fromJson(e.value, id: e.key),
      ]..sort((a, b) => b.at.compareTo(a.at));
      return StaffAttendanceMonth(month: month, today: today == null ? null : StaffDay.fromJson(today), days: days, regularizations: regs, checkInBy: _checkInBy, checkOutBy: _session.role.checkOut);
    },
  );

  @override
  Future<void> checkIn() async {
    await MockLatency.wait();
    final now = Clock.now();
    final id = StaffDay.idFor(isoDay(now), _session.staffId);
    if ('${_store.staffDays[id]?['in'] ?? ''}'.isNotEmpty) throw AppException(message: 'You already checked in today.');
    _store.staffDays[id] = checkInDoc(staffId: _session.staffId, uid: _session.uid, date: isoDay(now), time: hhmm(now), checkInBy: _checkInBy);
    _store.notify();
  }

  @override
  Future<void> checkOut() async {
    await MockLatency.wait();
    final now = Clock.now();
    final id = StaffDay.idFor(isoDay(now), _session.staffId);
    final cur = _store.staffDays[id];
    if (cur == null) throw AppException(message: 'Check in before checking out.');
    _store.staffDays[id] = {...cur, ...checkOutPatch(staffId: _session.staffId, uid: _session.uid, time: hhmm(now), checkOutBy: _session.role.checkOut)};
    _store.notify();
  }

  @override
  Future<void> saveRegularization(RegularizationDraft draft, {String? id}) async {
    await MockLatency.wait();
    final errors = draft.validate(isoDay(Clock.now()));
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    final cur = id == null ? null : _store.regularizations[id];
    if (cur != null && cur['status'] != 'Pending') throw AppException(message: 'The office already decided this request.');
    final docId = id ?? newRegularizationId();
    _store.regularizations[docId] = regularizationDoc(id: docId, draft: draft, staffId: _session.staffId, uid: _session.uid, at: cur?['at'] as String?);
    _store.notify();
  }

  @override
  Future<void> withdrawRegularization(String id) async {
    await MockLatency.wait();
    if (_store.regularizations[id]?['status'] != 'Pending') throw AppException(message: 'Only pending requests can be withdrawn.');
    _store.regularizations.remove(id);
    _store.notify();
  }
}

class MockStaffLeaveRepository implements IStaffLeaveRepository {
  MockStaffLeaveRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  LeaveOverview _overview() {
    final id = _session.staffId;
    final live = [for (final e in _store.staffLeaves.entries) if (e.value['staffId'] == id) StaffLeave.fromJson(e.value, id: e.key)];
    final ids = {for (final l in live) l.id};
    final gone = [
      for (final e in _store.withdrawnLeaves.entries)
        if (e.value['teacherId'] == id && !ids.contains(e.key)) StaffLeave.fromJson(e.value, id: e.key, status: 'Cancelled'),
    ];
    return LeaveOverview(policy: LeavePolicy.fromJson(_store.leavePolicy).withQuota(_session.role.leaveQuota), leaves: [...live, ...gone]..sort((a, b) => b.createdAt.compareTo(a.createdAt)));
  }

  @override
  Stream<LeaveOverview> watch() => cacheFirst(
    cache: _cache,
    key: 'staffleave:${_session.staffId}',
    refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      return _overview();
    },
  );

  @override
  Future<StaffLeave> apply(LeaveDraft draft) async {
    await MockLatency.wait();
    final current = _overview();
    final errors = draft.validate(LeaveOverview(policy: current.policy, leaves: [for (final l in current.leaves) if (l.status != 'Cancelled') l]));
    if (errors.isNotEmpty) throw AppException(message: errors.values.first);
    final id = newLeaveId(), createdAt = nowUtc();
    final doc = leaveDoc(id: id, draft: draft, staffId: _session.staffId, uid: _session.uid, createdAt: createdAt);
    final staff = _store.staff[_session.staffId];
    _store.staffLeaves[id] = doc;
    _store.approvals['lv_$id'] = leaveMirrorDoc(
      leaveId: id, type: draft.type, from: draft.from, to: draft.to, days: draft.days, reason: draft.reason.trim(), createdAt: createdAt,
      requester: '${staff?['name'] ?? _session.user?.name ?? ''}', dept: '${staff?['department'] ?? 'Staff'}', uid: _session.uid,
    );
    _store.notify();
    return StaffLeave.fromJson(doc, id: id);
  }

  @override
  Future<void> withdraw(String id) async {
    await MockLatency.wait();
    final cur = _store.staffLeaves[id];
    if (cur == null || cur['status'] != 'Pending') throw AppException(message: 'Only pending requests can be withdrawn.');
    _store.withdrawnLeaves[id] = withdrawnLeaveDoc(cur, staffId: _session.staffId, uid: _session.uid);
    _store.staffLeaves.remove(id);
    _store.notify();
  }
}

class MockCrewRepository implements ICrewRepository {
  MockCrewRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<CrewContext> watchContext() => cacheFirst(
    cache: _cache, key: 'ctx:${_session.crewId}', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      final me = _session.me;
      final bus = _store.buses[me.busId];
      final partner = bus == null ? null : _store.crew.values.where((c) => c.busId == bus.id && c.id != me.id).firstOrNull;
      return CrewContext(me: me, bus: bus, partner: partner, schoolName: DemoStore.schoolName);
    },
  );
}

class MockStudentRepository implements IStudentRepository {
  MockStudentRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;

  @override
  Stream<List<BusStudent>> watchRoster(String busId) => cacheFirst(
    cache: _cache, key: 'roster:$busId', refreshOn: _session.store.changes,
    fetch: () async {
      await MockLatency.wait();
      return _session.store.students.values.where((s) => s.busId == busId).toList()..sort(rosterOrder);
    },
  );
}

class MockTripRepository implements ITripRepository {
  MockTripRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<List<Trip>> watchDay(String busId, String date) => cacheFirst(
    cache: _cache, key: 'trips:$busId:$date', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      if (date == isoDay(Clock.now())) _store.ensureDay(busId, date);
      return _store.trips.values.where((t) => t.busId == busId && t.date == date).toList()..sort((a, b) => a.kind.index.compareTo(b.kind.index));
    },
  );

  @override
  Stream<List<Trip>> watchHistory(String busId) => cacheFirst(
    cache: _cache, key: 'history:$busId', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      final today = isoDay(Clock.now());
      return _store.trips.values.where((t) => t.busId == busId && (t.date != today || t.isCompleted)).toList()
        ..sort((a, b) {
          final c = b.date.compareTo(a.date);
          return c != 0 ? c : b.kind.index.compareTo(a.kind.index);
        });
    },
  );

  Future<void> _put(Trip t) async {
    await MockLatency.wait();
    _store.trips[t.id] = t;
    _store.notify();
  }

  @override
  Future<void> saveChecklist(Trip trip, Checklist checklist) => _put(_store.trips[trip.id]!.copyWith(checklist: checklist, checklistAt: Clock.now()));

  @override
  Future<void> startTrip(Trip trip, {int? odometer}) =>
      _put(_store.trips[trip.id]!.copyWith(status: TripStatus.active, startedAt: Clock.now(), startedBy: _session.crewId, odometerStart: odometer));

  @override
  Future<void> endTrip(Trip trip, {int? odometer, String note = ''}) async {
    final att = _store.attendance[trip.id];
    var next = att;
    if (att != null && trip.kind == TripKind.pickup) {
      for (final e in att.marks.entries) {
        if (e.value.status == MarkStatus.boarded) {
          next = next!.withMark(e.key, Mark(status: MarkStatus.dropped, at: Clock.now(), by: _session.crewId, byName: _session.me.name, stopId: e.value.stopId));
        }
      }
      _store.attendance[trip.id] = next!;
    }
    await _put(_store.trips[trip.id]!.copyWith(
      status: TripStatus.completed, endedAt: Clock.now(), endedBy: _session.crewId, odometerEnd: odometer, note: note,
      boarded: next?.boarded ?? 0, dropped: next?.dropped ?? 0, absent: next?.absent ?? 0,
    ));
  }

  @override
  Future<void> setCurrentStop(Trip trip, String? stopId) => _put(_store.trips[trip.id]!.copyWith(currentStopId: stopId));
}

class MockAttendanceRepository implements IAttendanceRepository {
  MockAttendanceRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<TripAttendance> watch(Trip trip) => cacheFirst(
    cache: _cache, key: 'att:${trip.id}', refreshOn: _store.changes,
    fetch: () async => _store.attendance[trip.id] ?? TripAttendance.empty(trip),
  );

  @override
  Future<void> mark(Trip trip, String studentId, MarkStatus? status, {String? stopId}) async {
    await MockLatency.wait();
    final current = _store.attendance[trip.id] ?? TripAttendance.empty(trip);
    final next = current.withMark(studentId, status == null ? null : Mark(status: status, at: Clock.now(), by: _session.crewId, byName: _session.me.name, stopId: stopId));
    _store.attendance[trip.id] = next;
    _store.trips[trip.id] = _store.trips[trip.id]!.copyWith(boarded: next.boarded, dropped: next.dropped, absent: next.absent);
    _store.notify();
  }

  @override
  Stream<List<TripAttendance>> watchBusHistory(String busId) => cacheFirst(
    cache: _cache, key: 'atthist:$busId', refreshOn: _store.changes,
    fetch: () async => _store.attendance.values.where((a) => a.busId == busId).toList()..sort((a, b) => b.date.compareTo(a.date)),
  );
}

class MockCrewAttendanceRepository implements ICrewAttendanceRepository {
  MockCrewAttendanceRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<CrewAttendance> watch(String month) => cacheFirst(
    cache: _cache, key: 'crewatt:${_session.crewId}:$month', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      final today = isoDay(Clock.now());
      final days = _store.crewDays.values.where((d) => d.crewId == _session.crewId && d.date.startsWith(month)).toList()..sort((a, b) => b.date.compareTo(a.date));
      return CrewAttendance(today: _store.crewDays[CrewDay.idFor(today, _session.crewId)], month: days, checkInBy: _session.role.checkInOr(_store.checkInBy), checkOutBy: _session.role.checkOut);
    },
  );

  @override
  Future<void> punchIn() async {
    await MockLatency.wait();
    final now = Clock.now();
    final id = CrewDay.idFor(isoDay(now), _session.crewId);
    if (_store.crewDays.containsKey(id)) throw AppException(message: 'You already checked in today.');
    final me = _session.me;
    _store.crewDays[id] = CrewDay(
      crewId: me.id, name: me.name, role: me.role.code, busId: me.busId ?? '', date: isoDay(now), inTime: hhmm(now),
      status: isLate(hhmm(now), _session.role.checkInOr(_store.checkInBy)) ? 'Late' : 'Present',
    );
    _store.notify();
  }

  @override
  Future<void> punchOut() async {
    await MockLatency.wait();
    final now = Clock.now();
    final id = CrewDay.idFor(isoDay(now), _session.crewId);
    final d = _store.crewDays[id];
    if (d == null) throw AppException(message: 'Check in before checking out.');
    _store.crewDays[id] = CrewDay(crewId: d.crewId, name: d.name, role: d.role, busId: d.busId, date: d.date, inTime: d.inTime, outTime: hhmm(now), status: d.status, source: d.source, note: d.note,
        earlyOut: isEarlyOut(hhmm(now), _session.role.checkOut));
    _store.notify();
  }
}

class MockCrewLeaveRepository implements ILeaveRepository {
  MockCrewLeaveRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<List<CrewLeave>> watch() => cacheFirst(
    cache: _cache, key: 'leaves:${_session.crewId}', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      return _store.leaves.values.where((l) => l.crewId == _session.crewId).toList()
        ..sort((a, b) => (b.appliedAt ?? DateTime(0)).compareTo(a.appliedAt ?? DateTime(0)));
    },
  );

  @override
  Stream<Map<String, int>> watchQuota() => cacheFirst(
    cache: _cache, key: 'leavequota:${_session.uid}', refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      return _session.role.leaveQuota;
    },
  );

  @override
  Future<CrewLeave> apply({required String type, required String from, required String to, required String reason}) async {
    await MockLatency.wait();
    if (to.compareTo(from) < 0) throw AppException(message: 'The end date is before the start date.');
    final me = _session.me;
    final l = CrewLeave(
      id: 'lv_${me.id}_${Clock.now().millisecondsSinceEpoch}', crewId: me.id, name: me.name, role: me.role.code, busId: me.busId ?? '',
      type: type, from: from, to: to, reason: reason, appliedAt: Clock.now(),
    );
    _store.leaves[l.id] = l;
    _store.notify();
    return l;
  }

  @override
  Future<void> withdraw(String id) async {
    await MockLatency.wait();
    _store.leaves.remove(id);
    _store.notify();
  }
}


/// `stf_tasks` of the demo school: the same filter, order and status writes as the Firebase backend.
class MockStaffTaskRepository implements IStaffTaskRepository {
  MockStaffTaskRepository(this._session, this._cache);
  final MockSession _session;
  final CacheService _cache;
  DemoStore get _store => _session.store;

  @override
  Stream<List<StaffTask>> watch() => cacheFirst(
    cache: _cache,
    key: 'tasks:${_session.staffId}',
    refreshOn: _store.changes,
    fetch: () async {
      await MockLatency.wait();
      return [
        for (final e in _store.tasks.entries)
          if (e.value['assigneeStaffId'] == _session.staffId) StaffTask.fromJson(e.value, id: e.key),
      ]..sort(taskOrder);
    },
  );

  StaffTask _mine(String id) {
    final cur = _store.tasks[id];
    if (cur == null) throw AppException(message: 'This task no longer exists.');
    final t = StaffTask.fromJson(cur, id: id);
    if (t.assigneeStaffId != _session.staffId) throw AppException(message: 'This task is assigned to someone else.', statusCode: 403);
    return t;
  }

  @override
  Future<void> start(String id) async {
    await MockLatency.wait();
    final t = _mine(id);
    if (!t.canStart) throw AppException(message: 'This task is already ${t.status.toLowerCase()}.');
    _store.tasks[id] = {..._store.tasks[id]!, ...startTaskPatch(uid: _session.uid, at: nowUtc())};
    _store.notify();
  }

  @override
  Future<void> complete(String id, {String note = ''}) async {
    await MockLatency.wait();
    final t = _mine(id);
    if (!t.canComplete) throw AppException(message: 'This task is already ${t.status.toLowerCase()}.');
    _store.tasks[id] = {..._store.tasks[id]!, ...doneTaskPatch(uid: _session.uid, at: nowUtc(), note: note)};
    _store.notify();
  }
}
