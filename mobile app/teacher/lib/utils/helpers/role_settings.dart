/// Per-role (designation) settings the server copies onto the staff member's own card `staff_self/{staffId}` (card
/// version 3): check-in/out timing, leave quota overrides and the monthly salary. Every field may be missing on older
/// cards; missing means "the role has no setting" and the school-wide defaults apply.
library;


final _hhmmPattern = RegExp(r'^\d{1,2}:\d{2}$');

String _hhmmOrEmpty(Object? v) {
  final s = '${v ?? ''}'.trim();
  return _hhmmPattern.hasMatch(s) ? s : '';
}

int _minsOf(String hhmm) {
  final p = hhmm.split(':');
  return (int.tryParse(p.first) ?? 0) * 60 + (p.length > 1 ? int.tryParse(p[1]) ?? 0 : 0);
}

/// The role's check-in / check-out times from the card (`''` = the role has none).
({String checkIn, String checkOut}) roleTimingOf(Map<String, dynamic>? self) {
  final t = self?['timing'];
  if (t is! Map) return (checkIn: '', checkOut: '');
  return (checkIn: _hhmmOrEmpty(t['checkIn']), checkOut: _hhmmOrEmpty(t['checkOut']));
}

/// The check-in cut-off for this person: the role's `timing.checkIn` when set, else the school policy's [fallback].
String effectiveCheckInBy(Map<String, dynamic>? self, String fallback) {
  final role = roleTimingOf(self).checkIn;
  return role.isNotEmpty ? role : fallback;
}

/// A check-in after [checkInBy] is `Late`, otherwise `Present`.
String checkInStatus(String inTime, String checkInBy) => _minsOf(inTime) > _minsOf(checkInBy) ? 'Late' : 'Present';

/// True when [outTime] is before the role's check-out time. No role check-out time (`''`) = never early.
bool isEarlyOut(String? outTime, String roleCheckOut) {
  if (outTime == null || !_hhmmPattern.hasMatch(outTime) || roleCheckOut.isEmpty) return false;
  return _minsOf(outTime) < _minsOf(roleCheckOut);
}

/// The yearly entitlement of leave type [typeId]: the card's `leaveQuota[typeId]` when present, else [policyTotal].
int leaveTotalFor(Map<String, dynamic>? self, String typeId, int policyTotal) {
  final q = self?['leaveQuota'];
  if (q is! Map || !q.containsKey(typeId)) return policyTotal;
  final v = q[typeId];
  final n = v is num ? v.toInt() : int.tryParse('$v');
  return n == null || n < 0 ? policyTotal : n;
}

/// The person's monthly salary (integer paise) from the card; null when the card has none.
class StaffSalary {
  const StaffSalary({required this.monthlyPaise, this.asOf = '', this.incrementPaise, this.incrementFrom = ''});
  final int monthlyPaise;
  final String asOf;
  final int? incrementPaise;
  final String incrementFrom;

  static int? _int(Object? v) => v is num ? v.toInt() : int.tryParse('${v ?? ''}');

  static StaffSalary? fromCard(Map<String, dynamic>? self) => fromJson(self?['salary']);

  static StaffSalary? fromJson(Object? s) {
    if (s is! Map) return null;
    final monthly = _int(s['monthlyPaise']);
    if (monthly == null) return null;
    final inc = s['lastIncrement'];
    final incAmount = inc is Map ? _int(inc['amountPaise']) : null;
    return StaffSalary(
      monthlyPaise: monthly,
      asOf: '${s['asOf'] ?? ''}',
      incrementPaise: incAmount,
      incrementFrom: incAmount == null ? '' : '${(inc as Map)['effectiveFrom'] ?? ''}',
    );
  }

  Map<String, dynamic> toJson() => {
    'monthlyPaise': monthlyPaise,
    'asOf': asOf,
    'lastIncrement': incrementPaise == null ? null : {'amountPaise': incrementPaise, 'effectiveFrom': incrementFrom},
  };

  /// "₹17,000"
  String get monthlyLabel => formatPaise(monthlyPaise);

  /// "+₹2,000 from 1 Dec 2026" / "−₹500 from 1 Dec 2026"; null without an increment.
  String? get incrementLabel {
    final a = incrementPaise;
    if (a == null) return null;
    final date = formatDayMonthYear(incrementFrom);
    return '${a < 0 ? '−' : '+'}${formatPaise(a.abs())}${date.isEmpty ? '' : ' from $date'}';
  }

  @override
  bool operator ==(Object other) =>
      other is StaffSalary && other.monthlyPaise == monthlyPaise && other.asOf == asOf && other.incrementPaise == incrementPaise && other.incrementFrom == incrementFrom;

  @override
  int get hashCode => Object.hash(monthlyPaise, asOf, incrementPaise, incrementFrom);
}

/// Indian digit grouping of a non-negative integer: 1234567 -> "12,34,567".
String indianGrouping(int n) {
  final s = n.abs().toString();
  if (s.length <= 3) return s;
  final last3 = s.substring(s.length - 3);
  var rest = s.substring(0, s.length - 3);
  final parts = <String>[];
  while (rest.length > 2) {
    parts.insert(0, rest.substring(rest.length - 2));
    rest = rest.substring(0, rest.length - 2);
  }
  if (rest.isNotEmpty) parts.insert(0, rest);
  return '${parts.join(',')},$last3';
}

/// Paise as rupees with Indian grouping, no paise when whole: 1700000 -> "₹17,000", 1700050 -> "₹17,000.50",
/// -50000 -> "−₹500".
String formatPaise(int paise) {
  final sign = paise < 0 ? '−' : '';
  final abs = paise.abs();
  final rupees = indianGrouping(abs ~/ 100);
  final rem = abs % 100;
  return '$sign₹$rupees${rem == 0 ? '' : '.${rem.toString().padLeft(2, '0')}'}';
}

const _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// "2026-12-01" -> "1 Dec 2026"; anything unparseable comes back unchanged.
String formatDayMonthYear(String ymd) {
  final m = RegExp(r'^(\d{4})-(\d{2})-(\d{2})').firstMatch(ymd);
  if (m == null) return ymd;
  final month = int.parse(m.group(2)!);
  if (month < 1 || month > 12) return ymd;
  return '${int.parse(m.group(3)!)} ${_months[month - 1]} ${m.group(1)}';
}
