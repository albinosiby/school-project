/// The app's notion of "now". Tests replace [now] to pin dates and check-in times.
class Clock {
  Clock._();
  static DateTime Function() now = DateTime.now;
}

/// Now as a UTC ISO string, the format every app writes (`2026-10-27T04:25:00.000Z`).
String nowUtc() => Clock.now().toUtc().toIso8601String();

/// YYYY-MM-DD of a local date.
String isoDay(DateTime d) =>
    '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}-${d.day.toString().padLeft(2, '0')}';

/// YYYY-MM of a local date.
String isoMonth(DateTime d) => '${d.year.toString().padLeft(4, '0')}-${d.month.toString().padLeft(2, '0')}';

/// HH:mm of a local time.
String hhmm(DateTime d) => '${d.hour.toString().padLeft(2, '0')}:${d.minute.toString().padLeft(2, '0')}';

/// "08:15" -> 495; NaN-like inputs give null.
int? minutesOf(String? hhmm) {
  final m = RegExp(r'^(\d{1,2}):(\d{2})$').firstMatch((hhmm ?? '').trim());
  if (m == null) return null;
  return int.parse(m[1]!) * 60 + int.parse(m[2]!);
}

/// A check-in after [checkInBy] is Late (contract 12.1 / 14.5); unparsable times are never late.
bool isLate(String? time, String checkInBy) {
  final a = minutesOf(time), b = minutesOf(checkInBy);
  return a != null && b != null && a > b;
}

/// A check-out before [checkOutBy] (the role's check-out time) is a "Left early" day; no time set or unparsable times
/// are never early.
bool isEarlyOut(String? time, String checkOutBy) {
  final a = minutesOf(time), b = minutesOf(checkOutBy);
  return a != null && b != null && a < b;
}

/// "06:45" -> "6:45 AM".
String clock24(String? t) {
  final m = minutesOf(t);
  if (m == null) return '--:--';
  final h = m ~/ 60, min = (m % 60).toString().padLeft(2, '0');
  return '${h % 12 == 0 ? 12 : h % 12}:$min ${h < 12 ? 'AM' : 'PM'}';
}

/// A DateTime as "6:45 AM".
String clock(DateTime? d) => d == null ? '--:--' : clock24(hhmm(d));

/// "2026-10-31" -> "Fri, 31 Oct".
String fmtIsoDay(String iso) {
  final d = DateTime.tryParse(iso);
  if (d == null) return iso;
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${days[d.weekday - 1]}, ${d.day} ${months[d.month - 1]}';
}
