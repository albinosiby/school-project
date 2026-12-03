import 'package:intl/intl.dart';

/// Date/time helpers shared by modules. Dates are plain [DateTime]s; use [dateOnly] to compare days.
DateTime dateOnly(DateTime d) => DateTime(d.year, d.month, d.day);
bool sameDay(DateTime a, DateTime b) =>
    a.year == b.year && a.month == b.month && a.day == b.day;
DateTime today() => dateOnly(DateTime.now());
DateTime plusDays(int n, {DateTime? from}) =>
    dateOnly(from ?? DateTime.now()).add(Duration(days: n));

String fmtDate(DateTime d, {bool year = false}) =>
    DateFormat(year ? 'EEE, d MMM yyyy' : 'EEE, d MMM').format(d);
String fmtShort(DateTime d) => DateFormat('d MMM').format(d);
String fmtMonth(DateTime d) => DateFormat('MMMM yyyy').format(d);
String fmtClock(DateTime d) => DateFormat('h:mm a').format(d);

/// "Today", "Tomorrow", "Yesterday" or the weekday/date.
String fmtDay(DateTime d, {DateTime? now}) {
  final n = dateOnly(now ?? DateTime.now());
  final diff = dateOnly(d).difference(n).inDays;
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Tomorrow';
  if (diff == -1) return 'Yesterday';
  return fmtDate(d);
}

/// Minutes since midnight -> "09:30 AM".
String fmtMinute(int minute) => DateFormat(
  'hh:mm a',
).format(DateTime(2000, 1, 1, minute ~/ 60, minute % 60));

/// Timestamp label used in message lists.
String relTime(DateTime d, {DateTime? now}) {
  final n = now ?? DateTime.now();
  final diff = dateOnly(n).difference(dateOnly(d)).inDays;
  if (diff == 0) return DateFormat('h:mm a').format(d);
  if (diff == 1) return 'Yesterday';
  return DateFormat('d MMM').format(d);
}

String inr(num amount) => NumberFormat.currency(
  locale: 'en_IN',
  symbol: '₹',
  decimalDigits: 0,
).format(amount);

/// Integer paise as rupees with Indian grouping: 1700000 -> "₹17,000", 1234567 -> "₹12,345.67", -200000 -> "−₹2,000".
String rupees(int paise) {
  final abs = paise.abs();
  final text = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: abs % 100 == 0 ? 0 : 2).format(abs / 100);
  return paise < 0 ? '−$text' : text;
}

/// A salary change with its sign: "+₹2,000" or "−₹2,000".
String signedRupees(int paise) => paise < 0 ? rupees(paise) : '+${rupees(paise)}';

/// "YYYY-MM-DD" -> "1 Dec 2026" (the input itself when it is not a date).
String fmtDayMonthYear(String iso) {
  final d = DateTime.tryParse(iso);
  return d == null ? iso : DateFormat('d MMM yyyy').format(d);
}

/// The profile's salary lines: "Monthly salary ₹17,000" and, when known, "Last increment +₹2,000 from 1 Dec 2026".
(String, String?) salaryLines(int monthlyPaise, {int? incrementPaise, String effectiveFrom = ''}) => (
  'Monthly salary ${rupees(monthlyPaise)}',
  incrementPaise == null
      ? null
      : 'Last increment ${signedRupees(incrementPaise)}${effectiveFrom.isEmpty ? '' : ' from ${fmtDayMonthYear(effectiveFrom)}'}',
);
