import 'package:equatable/equatable.dart';
import '../../../utils/helpers/clock.dart' show minutesOf;

/// What Profile and the headers show about the signed-in member. Office staff: the `staff/{staffId}` directory record
/// (never `staff_hr`, which is private to the office). Bus helpers: their `tr_crew/{crewId}` record.
class StaffProfile extends Equatable {
  const StaffProfile({
    required this.name,
    required this.designation,
    this.empId = '',
    this.phone = '',
    this.email = '',
    this.department = '',
    this.joined = '',
    this.status = '',
    this.schoolName = '',
    this.bus = '',
    this.bloodGroup = '',
    this.address = '',
    this.emergency = '',
    this.photo,
    this.salary,
  });

  /// Own current salary from the `staff_self` card (null when the role has no salary set).
  final Salary? salary;

  /// The office's photo (`staff_hr_photos/{staffId}.image`, a JPEG data URL), if any.
  final String? photo;

  StaffProfile withPhoto(String? image) => image == null || image.isEmpty
      ? this
      : StaffProfile(
          name: name, designation: designation, empId: empId, phone: phone, email: email, department: department, joined: joined,
          status: status, schoolName: schoolName, bus: bus, bloodGroup: bloodGroup, address: address, emergency: emergency, photo: image,
          salary: salary,
        );
  final String name, designation, empId, phone, email, department, joined, status, schoolName, bus, bloodGroup, address, emergency;

  /// Fills in what the school office keeps in Staff & HR, from the server-built `staff_self/{staffId}` card
  /// (functions/staffSelf.js; never `staff_hr` itself): official employee id, joining date, blood group, address and
  /// emergency contact; the directory / crew record's own phone and joining date win when they are set.
  StaffProfile withStaffCard(Map<String, dynamic>? card) {
    if (card == null) return this;
    String t(Object? v) => v == null ? '' : '$v'.trim();
    Map<String, dynamic> m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
    final current = m(m(card['addresses'])['current']), em = m(card['emergency']);
    final address = [current['line1'], current['line2'], current['city'], current['district'], current['state'], current['pin']]
        .map(t)
        .where((v) => v.isNotEmpty)
        .join(', ');
    final relation = t(em['relationship']);
    final emergency = [
      if (t(em['name']).isNotEmpty) '${t(em['name'])}${relation.isEmpty ? '' : ' ($relation)'}',
      if (t(em['mobile']).isNotEmpty) t(em['mobile']),
    ].join(' · ');
    String pick(String mine, String hr) => mine.trim().isNotEmpty ? mine : hr;
    return StaffProfile(
      name: name,
      designation: designation,
      empId: t(card['empId']).isNotEmpty ? t(card['empId']) : empId,
      phone: pick(phone, t(card['phone'])),
      email: email,
      department: pick(department, t(card['department'])),
      joined: pick(joined, t(card['joined'])),
      status: status,
      schoolName: schoolName,
      bus: bus,
      bloodGroup: t(card['bloodGroup']),
      address: address,
      emergency: emergency,
      photo: photo,
      salary: RoleSettings.fromCard(card).salary,
    );
  }

  /// From the `staff` directory record (only the fields the apps use; contract section 3).
  factory StaffProfile.fromStaff(Map<String, dynamic>? j, {required String fallbackName, required String designation, required String email, String schoolName = ''}) =>
      StaffProfile(
        name: '${j?['name'] ?? ''}'.isEmpty ? fallbackName : '${j!['name']}',
        designation: '${j?['designation'] ?? ''}'.isEmpty ? designation : '${j!['designation']}',
        empId: '${j?['empId'] ?? ''}',
        phone: '${j?['phone'] ?? ''}',
        email: '${j?['email'] ?? ''}'.isEmpty ? email : '${j!['email']}',
        department: '${j?['department'] ?? ''}',
        joined: '${j?['joined'] ?? ''}',
        status: '${j?['status'] ?? ''}',
        schoolName: schoolName,
      );

  /// From the helper's `tr_crew` record.
  factory StaffProfile.fromCrew(Map<String, dynamic>? j, {required String fallbackName, required String email, String schoolName = ''}) => StaffProfile(
    name: '${j?['name'] ?? ''}'.isEmpty ? fallbackName : '${j!['name']}',
    designation: 'Bus Helper',
    empId: '${j?['empId'] ?? ''}',
    phone: '${j?['phone'] ?? ''}',
    email: '${j?['email'] ?? ''}'.isEmpty ? email : '${j!['email']}',
    department: 'Transport',
    joined: '${j?['joined'] ?? ''}',
    status: '${j?['status'] ?? ''}',
    schoolName: schoolName,
    bus: '${j?['bus'] ?? ''}',
  );

  @override
  List<Object?> get props => [name, designation, empId, phone, email, department, joined, status, schoolName, bus, bloodGroup, address, emergency, photo, salary];
}


/// What the server projects about the person's role into their own `staff_self/{staffId}` card (version 3, DATA_CONTRACT
/// §19; functions/rolePolicies.js `selfRoleFields`): the role's check-in / check-out time, leave quota overrides and
/// their own salary. A missing field (older card, no card, no staffId) means the role has no setting.
class RoleSettings extends Equatable {
  const RoleSettings({this.checkIn = '', this.checkOut = '', this.leaveQuota = const {}, this.salary});
  static const none = RoleSettings();

  /// HH:mm, or '' when the role has no time.
  final String checkIn, checkOut;

  /// Yearly days per leave type id (office: `set_leave_policy` type ids such as "CL"; bus helpers: crew leave type names
  /// such as "Casual").
  final Map<String, int> leaveQuota;
  final Salary? salary;

  factory RoleSettings.fromCard(Map<String, dynamic>? card) {
    if (card == null) return none;
    Map<String, dynamic> m(Object? v) => v is Map ? Map<String, dynamic>.from(v) : const {};
    String time(Object? v) => v is String && minutesOf(v) != null ? v.trim() : '';
    final timing = m(card['timing']);
    return RoleSettings(
      checkIn: time(timing['checkIn']),
      checkOut: time(timing['checkOut']),
      leaveQuota: {
        for (final e in m(card['leaveQuota']).entries)
          if (_wholeInt(e.value) case final int n when n >= 0) e.key: n,
      },
      salary: Salary.fromJson(card['salary']),
    );
  }

  /// The time a check-in is Late after: the role's check-in time, else [fallback] (school or transport policy).
  String checkInOr(String fallback) => checkIn.isEmpty ? fallback : checkIn;

  @override
  List<Object?> get props => [checkIn, checkOut, leaveQuota, salary];
}

int? _wholeInt(Object? v) => v is int ? v : v is num && v == v.roundToDouble() ? v.toInt() : null;

/// `staff_self.salary`: the current monthly salary in paise and the last increment in effect.
class Salary extends Equatable {
  const Salary({required this.monthlyPaise, this.asOf = '', this.lastIncrementPaise, this.lastIncrementFrom = ''});
  final int monthlyPaise;
  final String asOf, lastIncrementFrom;
  final int? lastIncrementPaise;

  /// null for `salary: null`, a missing field or a malformed value.
  static Salary? fromJson(Object? j) {
    if (j is! Map) return null;
    final monthly = _wholeInt(j['monthlyPaise']);
    if (monthly == null) return null;
    final last = j['lastIncrement'] is Map ? j['lastIncrement'] as Map : const {};
    final amount = _wholeInt(last['amountPaise']);
    return Salary(
      monthlyPaise: monthly,
      asOf: '${j['asOf'] ?? ''}',
      lastIncrementPaise: amount,
      lastIncrementFrom: amount == null ? '' : '${last['effectiveFrom'] ?? ''}',
    );
  }

  /// "₹17,000".
  String get monthly => rupees(monthlyPaise);

  /// "+₹2,000 from 1 Dec 2026" (a cut shows as "−₹…"), or null without an increment.
  String? get lastIncrement {
    final a = lastIncrementPaise;
    if (a == null) return null;
    final from = fmtDayMonthYear(lastIncrementFrom);
    return '${rupees(a, sign: true)}${from.isEmpty ? '' : ' from $from'}';
  }

  @override
  List<Object?> get props => [monthlyPaise, asOf, lastIncrementPaise, lastIncrementFrom];
}

/// Paise as rupees with Indian grouping: 1234567800 -> "₹1,23,45,678"; paise shown only when not whole ("₹12.50").
/// Negative amounts get "−" (U+2212); [sign] adds "+" to positive ones.
String rupees(int paise, {bool sign = false}) {
  final abs = paise.abs(), whole = '${abs ~/ 100}', frac = abs % 100;
  var grouped = whole;
  if (whole.length > 3) {
    final head = whole.substring(0, whole.length - 3);
    final parts = <String>[];
    for (var i = head.length; i > 0; i -= 2) {
      parts.insert(0, head.substring(i - 2 < 0 ? 0 : i - 2, i));
    }
    grouped = '${parts.join(',')},${whole.substring(whole.length - 3)}';
  }
  final body = '₹$grouped${frac == 0 ? '' : '.${frac.toString().padLeft(2, '0')}'}';
  return paise < 0 ? '−$body' : sign && paise > 0 ? '+$body' : body;
}

/// "2026-12-01" -> "1 Dec 2026" ('' for anything else).
String fmtDayMonthYear(String iso) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})$').firstMatch(iso.trim());
  if (m == null) return '';
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  final month = int.parse(m[2]!);
  if (month < 1 || month > 12) return '';
  return '${int.parse(m[3]!)} ${months[month - 1]} ${m[1]}';
}
