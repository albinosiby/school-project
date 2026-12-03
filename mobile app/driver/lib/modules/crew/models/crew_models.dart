import 'package:equatable/equatable.dart';

/// The two transport crew roles (contract 14.1). Only drivers sign in to this app; the bus helper (`attendant`)
/// uses the Edvio Staff app and appears here as the driver's partner on the bus.
enum CrewRole { driver, attendant }

extension CrewRoleX on CrewRole {
  String get label => this == CrewRole.driver ? 'Driver' : 'Bus helper';
  String get title => label;
  String get code => name;
  static CrewRole parse(Object? v) => '$v' == 'attendant' ? CrewRole.attendant : CrewRole.driver;
}

/// `tr_crew/{id}`.
class CrewMember extends Equatable {
  const CrewMember({
    required this.id,
    required this.name,
    required this.role,
    this.empId = '',
    this.phone = '',
    this.email = '',
    this.status = 'Active',
    this.busId,
    this.bus,
    this.licenseNo,
    this.licenseExpiry,
    this.joined,
    this.address = '',
    this.emergencyName = '',
    this.emergencyPhone = '',
    this.photoUrl,
    this.bloodGroup = '',
    this.photo,
    this.terms = RoleTerms.none,
  });

  /// The school's settings for this person's role (timing, leave quota, salary) from the `staff_self` card.
  final RoleTerms terms;

  /// The office's photo of this crew member (`staff_hr_photos/{staffId}.image`, a JPEG data URL), if any.
  final String? photo;

  CrewMember withPhoto(String? image) => image == null || image.isEmpty
      ? this
      : CrewMember(
          id: id, name: name, role: role, empId: empId, phone: phone, email: email, status: status, busId: busId, bus: bus,
          licenseNo: licenseNo, licenseExpiry: licenseExpiry, joined: joined, address: address, emergencyName: emergencyName,
          emergencyPhone: emergencyPhone, photoUrl: photoUrl, bloodGroup: bloodGroup, photo: image, terms: terms,
        );

  /// This member with the role settings [t] (demo data; the Firebase build sets them from the HR card).
  CrewMember withTerms(RoleTerms t) => CrewMember(
    id: id, name: name, role: role, empId: empId, phone: phone, email: email, status: status, busId: busId, bus: bus,
    licenseNo: licenseNo, licenseExpiry: licenseExpiry, joined: joined, address: address, emergencyName: emergencyName,
    emergencyPhone: emergencyPhone, photoUrl: photoUrl, bloodGroup: bloodGroup, photo: photo, terms: t,
  );
  final String id, name, empId, phone, email, status, address, emergencyName, emergencyPhone, bloodGroup;
  final CrewRole role;
  final String? busId, bus, licenseNo, licenseExpiry, joined, photoUrl;

  bool get isDriver => role == CrewRole.driver;

  /// Fills in what the school office keeps in Staff & HR, from the server-built `staff_self/{staffId}` card
  /// (functions/staffSelf.js): the official employee id, joining date and driving licence always come from HR; phone,
  /// address and emergency contact keep the driver's own edits (`tr_crew`) and fall back to HR when those are empty.
  CrewMember withStaffCard(Map<String, dynamic>? card) {
    if (card == null) return this;
    String t(Object? v) => v == null ? '' : '$v'.trim();
    Map<String, dynamic> m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
    final teaching = m(card['teaching']), emergency = m(card['emergency']);
    final current = m(m(card['addresses'])['current']);
    final hrAddress = [current['line1'], current['line2'], current['city'], current['district'], current['state'], current['pin']]
        .map(t)
        .where((v) => v.isNotEmpty)
        .join(', ');
    final relation = t(emergency['relationship']);
    final hrEmergencyName = t(emergency['name']).isEmpty ? '' : '${t(emergency['name'])}${relation.isEmpty ? '' : ' ($relation)'}';
    String pick(String mine, String hr) => mine.trim().isNotEmpty ? mine : hr;
    String? hrOr(String hr, String? mine) => hr.isNotEmpty ? hr : mine;
    return CrewMember(
      id: id,
      name: name,
      role: role,
      empId: t(card['empId']).isNotEmpty ? t(card['empId']) : empId,
      phone: pick(phone, t(card['phone'])),
      email: email,
      status: status,
      busId: busId,
      bus: bus,
      licenseNo: hrOr(t(teaching['licenseNumber']), licenseNo),
      licenseExpiry: hrOr(t(teaching['licenseExpiry']), licenseExpiry),
      joined: hrOr(t(card['joined']), joined),
      address: pick(address, hrAddress),
      emergencyName: pick(emergencyName, hrEmergencyName),
      emergencyPhone: pick(emergencyPhone, t(emergency['mobile'])),
      photoUrl: photoUrl,
      bloodGroup: t(card['bloodGroup']),
      terms: RoleTerms.fromCard(card),
    );
  }
  bool get hasBus => (busId ?? '').isNotEmpty;

  factory CrewMember.fromJson(Map<String, dynamic> j, {String? id}) => CrewMember(
    id: id ?? '${j['id'] ?? ''}',
    name: '${j['name'] ?? ''}',
    role: CrewRoleX.parse(j['role']),
    empId: '${j['empId'] ?? ''}',
    phone: '${j['phone'] ?? ''}',
    email: '${j['email'] ?? ''}',
    status: '${j['status'] ?? 'Active'}',
    busId: _opt(j['busId']),
    bus: _opt(j['bus']),
    licenseNo: _opt(j['licenseNo']),
    licenseExpiry: _opt(j['licenseExpiry']),
    joined: _opt(j['joined']),
    address: '${j['address'] ?? ''}',
    emergencyName: '${j['emergencyName'] ?? ''}',
    emergencyPhone: '${j['emergencyPhone'] ?? ''}',
    photoUrl: _opt(j['photoUrl']),
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'name': name,
    'role': role.code,
    'empId': empId,
    'phone': phone,
    'email': email,
    'status': status,
    if (busId != null) 'busId': busId,
    if (bus != null) 'bus': bus,
    if (licenseNo != null) 'licenseNo': licenseNo,
    if (licenseExpiry != null) 'licenseExpiry': licenseExpiry,
    if (joined != null) 'joined': joined,
    'address': address,
    'emergencyName': emergencyName,
    'emergencyPhone': emergencyPhone,
    if (photoUrl != null) 'photoUrl': photoUrl,
  };

  CrewMember copyWith({
    String? phone,
    String? address,
    String? emergencyName,
    String? emergencyPhone,
    String? status,
    String? busId,
    String? bus,
  }) => CrewMember(
    id: id,
    name: name,
    role: role,
    empId: empId,
    phone: phone ?? this.phone,
    email: email,
    status: status ?? this.status,
    busId: busId ?? this.busId,
    bus: bus ?? this.bus,
    licenseNo: licenseNo,
    licenseExpiry: licenseExpiry,
    joined: joined,
    address: address ?? this.address,
    emergencyName: emergencyName ?? this.emergencyName,
    emergencyPhone: emergencyPhone ?? this.emergencyPhone,
    photoUrl: photoUrl,
    bloodGroup: bloodGroup,
    photo: photo,
    terms: terms,
  );

  @override
  List<Object?> get props => [
    id,
    name,
    role,
    empId,
    phone,
    email,
    status,
    busId,
    bus,
    licenseNo,
    licenseExpiry,
    joined,
    address,
    emergencyName,
    emergencyPhone,
    photoUrl,
    bloodGroup,
    photo,
    terms,
  ];
}

/// The person's role settings the server copies into `staff_self/{staffId}` (card version 3): check-in / check-out
/// times, leave quota per leave type and salary. A missing field (older card) means the role has no such setting.
class RoleTerms extends Equatable {
  const RoleTerms({this.checkIn = '', this.checkOut = '', this.leaveQuota = const {}, this.salary});
  static const none = RoleTerms();

  /// "HH:mm", or "" when the role has no timing.
  final String checkIn, checkOut;

  /// Days per year by leave type (crew: tr_crew_leaves.type names); empty = no quota.
  final Map<String, int> leaveQuota;
  final Salary? salary;

  factory RoleTerms.fromCard(Map<String, dynamic>? card) {
    if (card == null) return none;
    final timing = card['timing'] is Map ? Map<String, dynamic>.from(card['timing'] as Map) : const <String, dynamic>{};
    String time(Object? v) => v is String && RegExp(r'^\d{2}:\d{2}$').hasMatch(v.trim()) ? v.trim() : '';
    final quota = <String, int>{
      if (card['leaveQuota'] is Map)
        for (final e in (card['leaveQuota'] as Map).entries)
          if (e.value is num) '${e.key}': (e.value as num).toInt(),
    };
    return RoleTerms(checkIn: time(timing['checkIn']), checkOut: time(timing['checkOut']), leaveQuota: quota, salary: Salary.fromJson(card['salary']));
  }

  /// The check-in deadline: the role's own time when set, else the school's crew policy ([policyCheckInBy]).
  String effectiveCheckIn(String policyCheckInBy) => checkIn.isNotEmpty ? checkIn : policyCheckInBy;

  /// Whether a check-out at [out] ("HH:mm") is before the role's check-out time (false when the role has none).
  bool isEarlyOut(String out) => checkOut.isNotEmpty && out.compareTo(checkOut) < 0;

  @override
  List<Object?> get props => [checkIn, checkOut, leaveQuota, salary];
}

/// Monthly salary on the `staff_self` card; money is integer paise.
class Salary extends Equatable {
  const Salary({required this.monthlyPaise, this.asOf = '', this.lastIncrement});
  final int monthlyPaise;
  final String asOf;
  final SalaryIncrement? lastIncrement;

  static Salary? fromJson(Object? v) {
    if (v is! Map || v['monthlyPaise'] is! num) return null;
    return Salary(monthlyPaise: (v['monthlyPaise'] as num).toInt(), asOf: '${v['asOf'] ?? ''}', lastIncrement: SalaryIncrement.fromJson(v['lastIncrement']));
  }

  @override
  List<Object?> get props => [monthlyPaise, asOf, lastIncrement];
}

class SalaryIncrement extends Equatable {
  const SalaryIncrement({required this.amountPaise, this.effectiveFrom = ''});
  final int amountPaise;
  final String effectiveFrom;

  static SalaryIncrement? fromJson(Object? v) {
    if (v is! Map || v['amountPaise'] is! num) return null;
    return SalaryIncrement(amountPaise: (v['amountPaise'] as num).toInt(), effectiveFrom: '${v['effectiveFrom'] ?? ''}');
  }

  @override
  List<Object?> get props => [amountPaise, effectiveFrom];
}

String? _opt(Object? v) => v == null || '$v'.isEmpty ? null : '$v';

/// One stop of a bus route (contract 14.2), in route order.
class BusStop extends Equatable {
  const BusStop({required this.id, required this.name, this.landmark = ''});
  final String id, name, landmark;

  factory BusStop.fromJson(Map<String, dynamic> j) =>
      BusStop(id: '${j['id'] ?? ''}', name: '${j['name'] ?? ''}', landmark: '${j['landmark'] ?? ''}');
  Map<String, dynamic> toJson() => {'id': id, 'name': name, 'landmark': landmark};

  @override
  List<Object?> get props => [id, name, landmark];
}

/// `tr_buses/{id}`.
class Bus extends Equatable {
  const Bus({
    required this.id,
    required this.number,
    this.regNo = '',
    this.capacity = 0,
    this.totalSeats = 0,
    this.model = '',
    this.routeName = '',
    this.endPoint = '',
    this.driverId,
    this.driver,
    this.attendantId,
    this.attendant,
    this.stops = const [],
    this.pickupStart = '',
    this.dropStart = '',
    this.status = 'Active',
    this.studentCount = 0,
    this.note = '',
  });
  final String id, number, regNo, model, routeName, endPoint, pickupStart, dropStart, status, note;
  final int capacity, studentCount, totalSeats;
  int get availableSeats => (capacity - studentCount).clamp(0, capacity);
  final String? driverId, driver, attendantId, attendant;
  final List<BusStop> stops;

  /// "Bus 14"; a number the office already typed as "BUS-10" or "Bus 7" is shown as it is (no "Bus BUS-10").
  String get label => RegExp(r'^bus\b', caseSensitive: false).hasMatch(number.trim()) ? number.trim() : 'Bus $number';
  BusStop? stop(String? id) => id == null ? null : stops.where((s) => s.id == id).firstOrNull;

  factory Bus.fromJson(Map<String, dynamic> j, {String? id}) => Bus(
    id: id ?? '${j['id'] ?? ''}',
    number: '${j['number'] ?? ''}',
    regNo: '${j['regNo'] ?? ''}',
    capacity: (j['capacity'] as num?)?.toInt() ?? 0,
    totalSeats: (j['totalSeats'] as num?)?.toInt() ?? (j['capacity'] as num?)?.toInt() ?? 0,
    model: '${j['model'] ?? ''}',
    routeName: '${j['routeName'] ?? ''}',
    endPoint: '${j['endPoint'] ?? j['routeName'] ?? ''}',
    driverId: _opt(j['driverId']),
    driver: _opt(j['driver']),
    attendantId: _opt(j['attendantId']),
    attendant: _opt(j['attendant']),
    stops: [
      for (final s in (j['stops'] as List? ?? const []))
        if (s is Map) BusStop.fromJson(Map<String, dynamic>.from(s)),
    ],
    pickupStart: '${j['pickupStart'] ?? ''}',
    dropStart: '${j['dropStart'] ?? ''}',
    status: '${j['status'] ?? 'Active'}',
    studentCount: (j['studentCount'] as num?)?.toInt() ?? 0,
    note: '${j['note'] ?? ''}',
  );

  Map<String, dynamic> toJson() => {
    'id': id,
    'number': number,
    'regNo': regNo,
    'capacity': capacity,
    'totalSeats': totalSeats,
    'model': model,
    'routeName': routeName,
    'endPoint': endPoint,
    if (driverId != null) 'driverId': driverId,
    if (driver != null) 'driver': driver,
    if (attendantId != null) 'attendantId': attendantId,
    if (attendant != null) 'attendant': attendant,
    'stops': [for (final s in stops) s.toJson()],
    'pickupStart': pickupStart,
    'dropStart': dropStart,
    'status': status,
    'studentCount': studentCount,
    'note': note,
  };

  @override
  List<Object?> get props => [
    id,
    number,
    regNo,
    capacity,
    totalSeats,
    model,
    routeName,
    driverId,
    driver,
    attendantId,
    attendant,
    stops,
    endPoint,
    pickupStart,
    dropStart,
    status,
    studentCount,
    note,
  ];
}

/// What the signed-in crew member sees on Home: themselves, their bus and the other crew member of that bus.
class CrewContext extends Equatable {
  const CrewContext({required this.me, this.bus, this.partner, this.schoolName = ''});
  final CrewMember me;
  final Bus? bus;
  final CrewMember? partner;
  final String schoolName;

  @override
  List<Object?> get props => [me, bus, partner, schoolName];
}
