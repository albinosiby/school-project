import 'dart:async';
import '../modules/bus_attendance/models/attendance_models.dart';
import '../modules/crew/models/crew_models.dart';
import '../modules/crew_attendance/models/crew_attendance_models.dart';
import '../modules/crew_leave/models/leave_models.dart';
import '../modules/notices/models/notice_models.dart';
import '../modules/students/models/student_models.dart';
import '../modules/trips/models/trip_models.dart';
import '../modules/staff_attendance/models/staff_attendance_models.dart';
import '../modules/staff_leave/models/staff_leave_models.dart';
import '../utils/helpers/clock.dart';

/// In-memory school for the local backend (default build). Shapes follow data contract sections 12 and 14 (staff
/// records are kept as the same maps the Firebase backend writes); everything is fictional and relative to "now" so the
/// demo always has a live-looking day.
class DemoStore {
  DemoStore({DateTime? now}) : now = now ?? Clock.now() {
    _seed();
    _seedStaff();
  }
  final DateTime now;
  final _changes = StreamController<void>.broadcast();
  Stream<void> get changes => _changes.stream;
  void notify() => _changes.add(null);

  static const schoolName = 'Greenfield International School';
  static const password = 'shift123';
  static const driverEmail = 'rajesh.kumar@greenfield.edu';
  static const attendantEmail = 'sunita.devi@greenfield.edu';
  static const officeEmail = 'meera.office@greenfield.edu';
  static const helperEmail = attendantEmail;
  static const teacherEmail = 'anita.sharma@greenfield.edu';
  static const parentEmail = 'rahul.sharma@gmail.com';
  static const adminEmail = 'admin@greenfield.edu';
  static const schoolId = 'demo_school';
  static const officeStaffId = 'stf_041';
  static const helperStaffId = 'stf_088';

  /// `users/{uid}` of every demo login (the two staff logins plus logins of the other apps, which this app refuses).
  final users = <String, Map<String, dynamic>>{};

  /// `staff/{staffId}` directory records (never the private `staff_hr`).
  final staff = <String, Map<String, dynamic>>{};

  /// Office records, stored exactly as the Firebase backend writes them.
  final staffDays = <String, Map<String, dynamic>>{};
  final regularizations = <String, Map<String, dynamic>>{};
  final staffLeaves = <String, Map<String, dynamic>>{};
  final withdrawnLeaves = <String, Map<String, dynamic>>{};
  final approvals = <String, Map<String, dynamic>>{};
  Map<String, dynamic>? leavePolicy = {
    'types': [for (final t in kDefaultLeaveTypes.take(3)) {'id': t.id, 'name': t.name, 'type': t.type, 'total': t.total}],
    'checkInBy': '08:15',
  };

  /// `staff_self/{staffId}`: the server-built own card; here only its role fields (timing, leaveQuota, salary; version 3).
  final staffSelf = <String, Map<String, dynamic>>{};

  /// `stf_notifications/{id}`.
  final notifications = <String, Map<String, dynamic>>{};

  /// `stf_tasks/{id}` (DATA_CONTRACT §18), stored exactly as the dashboard writes them.
  final tasks = <String, Map<String, dynamic>>{};

  final crew = <String, CrewMember>{};
  final buses = <String, Bus>{};
  final students = <String, BusStudent>{};
  final trips = <String, Trip>{};
  final attendance = <String, TripAttendance>{};
  final crewDays = <String, CrewDay>{};
  final leaves = <String, CrewLeave>{};
  final notices = <Notice>[];
  String checkInBy = '06:30';

  String get today => isoDay(now);

  void _seed() {
    const stops = [
      BusStop(id: 'stp_01', name: 'Sector 14 Market', landmark: 'Near Mother Dairy booth'),
      BusStop(id: 'stp_02', name: 'DLF Phase 1 Gate', landmark: 'Main road pick'),
      BusStop(id: 'stp_03', name: 'Huda City Metro Gate 3', landmark: 'Auto stand'),
      BusStop(id: 'stp_04', name: 'Sushant Lok Phase 1', landmark: 'Park entrance'),
      BusStop(id: 'stp_05', name: 'Civil Lines Enclave', landmark: 'Temple corner'),
      BusStop(id: 'stp_06', name: 'Leisure Valley', landmark: 'Gate 2'),
    ];
    buses['bus_01'] = const Bus(
      id: 'bus_01',
      number: '14',
      regNo: 'DL-01-AB-4092',
      capacity: 42,
      model: '42-Seater AC Deluxe',
      routeName: 'Route 4B',
      driverId: 'crw_001',
      driver: 'Rajesh Kumar',
      attendantId: 'crw_002',
      attendant: 'Sunita Devi',
      stops: stops,
      pickupStart: '06:45',
      dropStart: '14:45',
      studentCount: 14,
    );
    crew['crw_001'] = const CrewMember(
      id: 'crw_001',
      name: 'Rajesh Kumar',
      role: CrewRole.driver,
      empId: 'TR-1004',
      phone: '+91 98765 43210',
      email: driverEmail,
      busId: 'bus_01',
      bus: 'Bus 14',
      licenseNo: 'DL-0420110149646',
      licenseExpiry: '2028-03-14',
      joined: '2018-04-02',
      address: 'H-42, Sector 21, Gurugram',
      emergencyName: 'Meena Kumar',
      emergencyPhone: '+91 98765 11111',
    );
    crew['crw_002'] = const CrewMember(
      id: 'crw_002',
      name: 'Sunita Devi',
      role: CrewRole.attendant,
      empId: 'TR-1009',
      phone: '+91 98765 22222',
      email: attendantEmail,
      busId: 'bus_01',
      bus: 'Bus 14',
      joined: '2021-07-12',
      address: 'B-7, Sector 9, Gurugram',
      emergencyName: 'Ramesh Devi',
      emergencyPhone: '+91 98765 33333',
    );
    crew['crw_003'] = const CrewMember(
      id: 'crw_003',
      name: 'Amit Verma',
      role: CrewRole.driver,
      empId: 'TR-1011',
      phone: '+91 98765 44444',
      email: 'amit.verma@greenfield.edu',
      busId: 'bus_02',
      bus: 'Bus 8',
    );
    buses['bus_02'] = const Bus(
      id: 'bus_02',
      number: '8',
      regNo: 'DL-01-CD-1180',
      capacity: 36,
      routeName: 'Route 2A',
      driverId: 'crw_003',
      driver: 'Amit Verma',
      stops: [],
      studentCount: 0,
    );

    const kids = <(String, String, String, String, int, String, String, String, String)>[
      ('stu_101', 'Aarav Sharma', '10', 'B', 18, 'Mr. Rahul Sharma', 'Father', '+91 98100 00001', 'stp_01'),
      ('stu_102', 'Ananya Patel', '10', 'B', 2, 'Mrs. Nisha Patel', 'Mother', '+91 98100 00002', 'stp_01'),
      ('stu_103', 'Rohan Verma', '10', 'B', 14, 'Mr. Sanjay Verma', 'Father', '+91 98100 00003', 'stp_02'),
      ('stu_104', 'Simran Kaur', '10', 'B', 4, 'Mr. Harpreet Singh', 'Father', '+91 98100 00004', 'stp_02'),
      ('stu_105', 'Meera Iyer', '10', 'A', 5, 'Mrs. Lakshmi Iyer', 'Mother', '+91 98100 00005', 'stp_03'),
      ('stu_106', 'Kabir Das', '9', 'A', 9, 'Mr. Alok Das', 'Father', '+91 98100 00006', 'stp_03'),
      ('stu_107', 'Ishita Roy', '9', 'A', 11, 'Mrs. Priya Roy', 'Mother', '+91 98100 00007', 'stp_03'),
      ('stu_108', 'Dev Malhotra', '8', 'C', 7, 'Mr. Vikram Malhotra', 'Father', '+91 98100 00008', 'stp_04'),
      ('stu_109', 'Zara Khan', '8', 'C', 21, 'Mrs. Farah Khan', 'Mother', '+91 98100 00009', 'stp_04'),
      ('stu_110', 'Arjun Nair', '8', 'A', 3, 'Mr. Suresh Nair', 'Father', '+91 98100 00010', 'stp_05'),
      ('stu_111', 'Tara Bose', '7', 'B', 15, 'Mrs. Rina Bose', 'Mother', '+91 98100 00011', 'stp_05'),
      ('stu_112', 'Vivaan Gupta', '7', 'B', 8, 'Mr. Manoj Gupta', 'Father', '+91 98100 00012', 'stp_06'),
      ('stu_113', 'Anika Mehta', '6', 'A', 12, 'Mrs. Pooja Mehta', 'Mother', '+91 98100 00013', 'stp_06'),
      ('stu_114', 'Yash Chauhan', '6', 'A', 19, 'Mr. Deepak Chauhan', 'Father', '+91 98100 00014', 'stp_06'),
    ];
    final bus = buses['bus_01']!;
    for (final k in kids) {
      students[k.$1] = BusStudent(
        id: k.$1,
        name: k.$2,
        grade: k.$3,
        section: k.$4,
        classId: 'cls_${k.$3}${k.$4}',
        roll: k.$5,
        grn: 'GIS-9${k.$1.substring(4)}',
        guardian: k.$6,
        relation: k.$7,
        phone: k.$8,
        busId: 'bus_01',
        busStopId: k.$9,
        busStop: bus.stop(k.$9)!.name,
        medicalNote: k.$1 == 'stu_101' ? 'Peanut allergy (EpiPen in front pouch)' : '',
      );
    }

    // history: the last 10 school days, both trips completed with a few absences
    for (var d = 1; d <= 12; d++) {
      final day = now.subtract(Duration(days: d));
      if (day.weekday == DateTime.sunday) continue;
      for (final kind in TripKind.values) {
        final start = DateTime(day.year, day.month, day.day, kind == TripKind.pickup ? 6 : 14, kind == TripKind.pickup ? 44 : 48);
        final marks = <String, Mark>{};
        var i = 0;
        for (final s in students.values) {
          i++;
          final absent = (d + i) % 7 == 0;
          marks[s.id] = Mark(
            status: absent ? MarkStatus.absent : MarkStatus.dropped,
            at: start.add(Duration(minutes: 4 + i * 3)),
            by: 'crw_002',
            byName: 'Sunita Devi',
            stopId: s.busStopId,
          );
        }
        final id = Trip.idFor(isoDay(day), 'bus_01', kind);
        final att = TripAttendance(
          tripId: id,
          busId: 'bus_01',
          bus: 'Bus 14',
          date: isoDay(day),
          kind: kind,
          total: students.length,
          marks: marks,
        );
        attendance[id] = att;
        trips[id] = Trip(
          id: id,
          busId: 'bus_01',
          bus: 'Bus 14',
          routeName: 'Route 4B',
          date: isoDay(day),
          kind: kind,
          status: TripStatus.completed,
          driverId: 'crw_001',
          driver: 'Rajesh Kumar',
          attendantId: 'crw_002',
          attendant: 'Sunita Devi',
          total: students.length,
          dropped: att.dropped,
          absent: att.absent,
          startedAt: start,
          startedBy: 'crw_001',
          endedAt: start.add(const Duration(minutes: 58)),
          endedBy: 'crw_001',
          checklist: const Checklist(brakes: true, lights: true, tyres: true, fuel: true, firstAid: true, cleanliness: true),
          checklistAt: start.subtract(const Duration(minutes: 20)),
          odometerStart: 48210 + d * 40,
          odometerEnd: 48230 + d * 40,
        );
      }
    }
    ensureDay('bus_01', today);

    for (final c in ['crw_001', 'crw_002']) {
      for (var d = 1; d <= 20; d++) {
        final day = now.subtract(Duration(days: d));
        if (day.weekday == DateTime.sunday) continue;
        final late = d % 6 == 0;
        crewDays[CrewDay.idFor(isoDay(day), c)] = CrewDay(
          crewId: c,
          name: crew[c]!.name,
          role: crew[c]!.role.code,
          busId: 'bus_01',
          date: isoDay(day),
          inTime: late ? '06:41' : '06:1${d % 10}',
          outTime: '16:0${d % 10}',
          status: d == 9
              ? 'Leave'
              : late
              ? 'Late'
              : 'Present',
        );
      }
    }
    leaves['lv_crw_001_1'] = CrewLeave(
      id: 'lv_crw_001_1',
      crewId: 'crw_001',
      name: 'Rajesh Kumar',
      role: 'driver',
      busId: 'bus_01',
      type: 'Casual',
      from: isoDay(now.subtract(const Duration(days: 9))),
      to: isoDay(now.subtract(const Duration(days: 9))),
      reason: 'Family function',
      status: 'Approved',
      appliedAt: now.subtract(const Duration(days: 14)),
      decidedBy: 'admin',
      decidedAt: now.subtract(const Duration(days: 12)),
    );
    leaves['lv_crw_002_1'] = CrewLeave(
      id: 'lv_crw_002_1',
      crewId: 'crw_002',
      name: 'Sunita Devi',
      role: 'attendant',
      busId: 'bus_01',
      type: 'Sick',
      from: isoDay(now.subtract(const Duration(days: 9))),
      to: isoDay(now.subtract(const Duration(days: 9))),
      reason: 'Fever',
      status: 'Approved',
      appliedAt: now.subtract(const Duration(days: 10)),
      decidedBy: 'admin',
      decidedAt: now.subtract(const Duration(days: 10)),
    );
    notices.addAll([
      Notice(
        id: 'ntc_1',
        title: 'Fog timings: pickup moves 20 minutes later from Monday',
        category: 'Transport',
        audience: 'Transport Routes',
        author: 'Transport Office',
        sentAt: now.subtract(const Duration(hours: 5)),
        urgent: true,
        pinned: true,
        body:
            'Because of the morning fog advisory, every route starts 20 minutes later from Monday until further notice. Inform parents at the stops today.',
      ),
      Notice(
        id: 'ntc_2',
        title: 'Bus 14 due for service on Saturday',
        category: 'Vehicle',
        audience: 'All Parents & Bus Drivers',
        author: 'Fleet Manager',
        sentAt: now.subtract(const Duration(days: 1)),
        body: 'Bus 14 goes to the workshop on Saturday. Bus 8 covers Route 4B for the afternoon drop.',
      ),
      Notice(
        id: 'ntc_3',
        title: 'Diwali break: school closed 29 Oct – 3 Nov',
        category: 'Holidays',
        audience: 'All School',
        author: 'Principal',
        sentAt: now.subtract(const Duration(days: 3)),
        body: 'School reopens on 4 November. No trips run during the break.',
      ),
      Notice(
        id: 'ntc_4',
        title: 'Exam marks window',
        category: 'Exams',
        audience: 'Teachers',
        author: 'Exam cell',
        sentAt: now.subtract(const Duration(days: 4)),
        body: 'Teachers only.',
      ),
    ]);
  }

  /// Today's two trips (contract 14.3).
  void ensureDay(String busId, String date) {
    final bus = buses[busId];
    if (bus == null) return;
    final total = students.values.where((s) => s.busId == busId).length;
    for (final kind in TripKind.values) {
      final id = Trip.idFor(date, busId, kind);
      trips.putIfAbsent(
        id,
        () => Trip(
          id: id,
          busId: busId,
          bus: bus.label,
          routeName: bus.routeName,
          date: date,
          kind: kind,
          total: total,
          driverId: bus.driverId ?? '',
          driver: bus.driver ?? '',
          attendantId: bus.attendantId ?? '',
          attendant: bus.attendant ?? '',
        ),
      );
    }
  }

  void _seedStaff() {
    String iso(DateTime d) => d.toUtc().toIso8601String();
    users['uid_meera'] = {
      'schoolId': schoolId, 'role': 'staff', 'staffId': officeStaffId, 'staffRole': 'office_staff', 'name': 'Meera Nair', 'email': officeEmail,
    };
    users['uid_sunita'] = {
      'schoolId': schoolId, 'role': 'attendant', 'staffId': helperStaffId, 'staffRole': 'helper', 'crewId': 'crw_002', 'name': 'Sunita Devi', 'email': helperEmail,
    };
    users['uid_rajesh'] = {'schoolId': schoolId, 'role': 'driver', 'crewId': 'crw_001', 'name': 'Rajesh Kumar', 'email': driverEmail};
    users['uid_anita'] = {'schoolId': schoolId, 'role': 'teacher', 'staffId': 'stf_025', 'staffRole': 'teacher', 'name': 'Mrs. Anita Sharma', 'email': teacherEmail};
    users['uid_parent'] = {'schoolId': schoolId, 'role': 'parent', 'name': 'Rahul Sharma', 'email': parentEmail};
    users['uid_admin'] = {'schoolId': schoolId, 'role': 'admin', 'name': 'School Admin', 'email': adminEmail};

    staffSelf[officeStaffId] = {
      'version': 3,
      'timing': {'checkIn': '', 'checkOut': '16:30'},
      'leaveQuota': {'CL': 14},
      'salary': {'monthlyPaise': 1900000, 'asOf': today, 'lastIncrement': {'amountPaise': 200000, 'effectiveFrom': '${now.year}-04-01'}},
    };
    staffSelf[helperStaffId] = {
      'version': 3,
      'timing': {'checkIn': '', 'checkOut': '15:30'},
      'leaveQuota': {'Casual': 8, 'Sick': 6},
      'salary': null, // the transport role has no base salary set yet
    };

    staff[officeStaffId] = {
      'name': 'Meera Nair', 'empId': 'GIS-E-1041', 'department': 'Administration', 'role': 'Office Staff', 'designation': 'Office Staff',
      'status': 'Active', 'phone': '+91 98111 20441', 'email': officeEmail, 'authUid': 'uid_meera', 'joined': '2019-06-03',
    };

    // the last four weeks of office check-ins (weekdays and Saturdays), a few late
    for (var d = 1; d <= 28; d++) {
      final day = now.subtract(Duration(days: d));
      if (day.weekday == DateTime.sunday) continue;
      final date = isoDay(day);
      if (d == 6 || d == 7) continue; // the approved leave below
      final late = d % 5 == 0;
      final inT = late ? '08:3${d % 10}' : '08:0${d % 10}';
      staffDays[StaffDay.idFor(date, officeStaffId)] = {
        'id': StaffDay.idFor(date, officeStaffId), 'staffId': officeStaffId, 'date': date, 'in': inT, 'out': '16:1${d % 10}',
        'status': late ? 'Late' : 'Present', 'note': '', 'source': d == 12 ? 'admin' : 'app',
        'teacherId': officeStaffId, 'updatedAt': iso(day), 'updatedBy': 'uid_meera',
      };
    }
    final regDay = isoDay(now.subtract(const Duration(days: 3)));
    regularizations['rg_demo_1'] = {
      'id': 'rg_demo_1', 'staffId': officeStaffId, 'date': regDay, 'type': 'Check-out', 'time': '17:30',
      'reason': 'Stayed back for the fee counter closing; forgot to punch out.', 'note': '', 'status': 'Pending',
      'at': iso(now.subtract(const Duration(days: 2))), 'teacherId': officeStaffId, 'updatedAt': iso(now.subtract(const Duration(days: 2))), 'updatedBy': 'uid_meera',
    };
    regularizations['rg_demo_0'] = {
      'id': 'rg_demo_0', 'staffId': officeStaffId, 'date': isoDay(now.subtract(const Duration(days: 15))), 'type': 'Check-in', 'time': '08:05',
      'reason': 'Phone battery was flat at the gate.', 'note': '', 'status': 'Approved', 'decisionNote': 'Verified with the gate register.',
      'decidedAt': iso(now.subtract(const Duration(days: 14))), 'at': iso(now.subtract(const Duration(days: 15))),
      'teacherId': officeStaffId, 'updatedAt': iso(now.subtract(const Duration(days: 14))), 'updatedBy': 'uid_admin',
    };

    Map<String, dynamic> leave(String id, String type, DateTime from, DateTime to, String reason, String status, {String note = '', DateTime? created}) {
      final f = isoDay(from), t = isoDay(to);
      return {
        'id': id, 'staffId': officeStaffId, 'from': f, 'to': t, 'start': f, 'end': t, 'type': type, 'days': leaveDays(f, t), 'coverage': 'Full Day',
        'reason': reason, 'handovers': <Object>[], 'status': status, 'createdAt': iso(created ?? from.subtract(const Duration(days: 5))),
        if (status != 'Pending') ...{'decidedBy': 'uid_admin', 'decidedAt': iso(from.subtract(const Duration(days: 3))), 'decisionNote': note},
        'teacherId': officeStaffId, 'updatedAt': iso(from.subtract(const Duration(days: 3))), 'updatedBy': 'uid_meera',
      };
    }

    staffLeaves['lr_demo_1'] = leave('lr_demo_1', 'Casual Leave', now.subtract(const Duration(days: 7)), now.subtract(const Duration(days: 6)), 'Family wedding in Kochi.', 'Approved', note: 'Approved. Ravi covers the front desk.');
    staffLeaves['lr_demo_2'] = leave('lr_demo_2', 'Medical Leave', now.subtract(const Duration(days: 40)), now.subtract(const Duration(days: 40)), 'Dental surgery appointment.', 'Rejected', note: 'Fee collection week: please pick another day.');
    staffLeaves['lr_demo_3'] = leave('lr_demo_3', 'Casual Leave', now.add(const Duration(days: 12)), now.add(const Duration(days: 12)), 'Bank work for the housing loan.', 'Pending', created: now.subtract(const Duration(days: 1)));

    notices.add(Notice(
      id: 'ntc_5',
      title: 'Staff meeting on Friday at 3:30 PM',
      category: 'Staff',
      audience: 'Staff & Teachers',
      author: 'Principal',
      sentAt: now.subtract(const Duration(hours: 20)),
      body: 'All teaching and non-teaching staff meet in the conference hall on Friday at 3:30 PM to plan the annual day. Office counters close at 3:15 PM that day.',
    ));
    notices.add(Notice(
      id: 'ntc_6',
      title: 'Fee counter timings during exams',
      category: 'Office',
      audience: 'Selected classes or people',
      author: 'Accounts',
      sentAt: now.subtract(const Duration(days: 2)),
      targetStaffIds: const [officeStaffId],
      body: 'During the term exams the fee counter is open 8:30 AM to 12:30 PM only. Please inform parents who call.',
    ));

    Map<String, dynamic> task(String id, String staffId, String name, String designation, String title, String location, String priority,
        DateTime due, String status, {String details = '', String? time, String? doneNote, Duration assignedAgo = const Duration(days: 1)}) {
      final created = iso(now.subtract(assignedAgo));
      return {
        'title': title, 'details': details, 'location': location, 'priority': priority, 'dueDate': isoDay(due), 'dueTime': ?time,
        'assigneeStaffId': staffId, 'assigneeName': name, 'assigneeDesignation': designation, 'status': status,
        'createdAt': created, 'createdBy': 'uid_admin', 'createdByName': 'Principal',
        if (status != 'Open') 'startedAt': iso(now.subtract(const Duration(hours: 20))),
        if (status == 'Done') ...{'doneAt': iso(now.subtract(const Duration(hours: 18))), 'doneNote': ?doneNote},
        'updatedAt': created, 'updatedBy': 'uid_admin',
      };
    }

    tasks['tsk_demo_1'] = task('tsk_demo_1', officeStaffId, 'Meera Nair', 'Office Staff', 'Print Class 10 admit cards', 'Front office', 'High', now, 'Open',
        details: 'Print and sign the admit cards for 10A and 10B before the parents meeting.', time: '15:00');
    tasks['tsk_demo_2'] = task('tsk_demo_2', officeStaffId, 'Meera Nair', 'Office Staff', 'File the fee receipts of November', 'Accounts room', 'Normal',
        now.subtract(const Duration(days: 1)), 'In progress', assignedAgo: const Duration(days: 3));
    tasks['tsk_demo_3'] = task('tsk_demo_3', officeStaffId, 'Meera Nair', 'Office Staff', 'Order printer toner', 'Front office', 'Low',
        now.subtract(const Duration(days: 4)), 'Done', doneNote: 'Ordered two cartridges.', assignedAgo: const Duration(days: 6));
    tasks['tsk_demo_4'] = task('tsk_demo_4', helperStaffId, 'Sunita Devi', 'Bus Attendant', 'Check the first-aid kit on Bus 14', 'Transport yard', 'Urgent',
        now.add(const Duration(days: 1)), 'Open', details: 'Replace anything expired and note what is missing.');

    void note(String id, String uid, String type, String title, String body, String route, Duration ago, {bool read = false}) =>
        notifications[id] = {'uid': uid, 'type': type, 'title': title, 'body': body, 'route': route, 'read': read, 'at': iso(now.subtract(ago))};
    note('ntf_1', 'uid_meera', 'leave', 'Leave approved', 'Your Casual Leave for 2 days was approved.', '/leave', const Duration(days: 10), read: true);
    note('ntf_2', 'uid_meera', 'notice', 'Staff meeting on Friday at 3:30 PM', 'All staff meet in the conference hall.', '/notices/ntc_5', const Duration(hours: 20));
    note('ntf_3', 'uid_meera', 'attendance', 'Correction approved', 'Your check-in correction was approved.', '/attendance', const Duration(days: 14), read: true);
    note('ntf_4', 'uid_sunita', 'transport', 'Fog timings from Monday', 'Pickup moves 20 minutes later from Monday.', '/notices/ntc_1', const Duration(hours: 5));
    note('ntf_5', 'uid_sunita', 'leave', 'Leave approved', 'Your Sick leave was approved.', '/leave', const Duration(days: 10), read: true);
    note('ntf_6', 'uid_sunita', 'general', 'Bus 14 service on Saturday', 'Bus 8 covers Route 4B for the afternoon drop.', '/bus', const Duration(days: 1));
  }
}
