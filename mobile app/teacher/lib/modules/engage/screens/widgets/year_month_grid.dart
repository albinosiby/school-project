import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../models/school_year_models.dart';

/// One month of the academic calendar as a grid: a row for every week (Monday first), every date of the month, and
/// what the school has on each date (holiday, exam, event, exam paper, weekly off, first or last day of a term).
class YearMonthGrid extends StatelessWidget {
  const YearMonthGrid({super.key, required this.month, required this.picked, required this.today, required this.rowsOn, required this.onMonth, required this.onPick});

  /// First day of the shown month.
  final DateTime month;
  final String picked, today;

  /// The rows that fall on a day (`yyyy-MM-dd`).
  final List<YearRow> Function(String iso) rowsOn;
  final ValueChanged<DateTime> onMonth;
  final ValueChanged<String> onPick;

  static const _days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  /// Marker tone of a row kind, most important first.
  static const kinds = {'holiday': Tone.success, 'exam': Tone.purple, 'paper': Tone.danger, 'event': Tone.warning, 'term': Tone.brand};
  static const _names = {'holiday': 'Holiday', 'exam': 'Exam', 'paper': 'Exam paper', 'event': 'Event', 'term': 'Term starts / ends'};

  @override
  Widget build(BuildContext context) {
    final first = DateTime(month.year, month.month), count = DateTime(month.year, month.month + 1, 0).day;
    final lead = first.weekday - 1, weeks = ((lead + count) / 7).ceil();
    return AppCard(
      radius: R.lg,
      padding: EdgeInsets.fromLTRB(8.w, 6.h, 8.w, 10.h),
      child: Column(
        children: [
          Row(
            children: [
              IconButton(key: const Key('month-prev'), tooltip: 'Previous month', onPressed: () => onMonth(DateTime(month.year, month.month - 1)), icon: const Icon(Icons.chevron_left_rounded)),
              Expanded(child: Text(DateFormat('MMMM yyyy').format(first), key: const Key('month-title'), textAlign: TextAlign.center, style: T.bodyStrong)),
              IconButton(key: const Key('month-next'), tooltip: 'Next month', onPressed: () => onMonth(DateTime(month.year, month.month + 1)), icon: const Icon(Icons.chevron_right_rounded)),
            ],
          ),
          Row(
            children: [
              for (final d in _days) Expanded(child: Text(d.toUpperCase(), textAlign: TextAlign.center, style: T.small.copyWith(fontSize: 10.sp, color: C.slate, letterSpacing: .4))),
            ],
          ),
          SizedBox(height: 4.h),
          for (var w = 0; w < weeks; w++)
            Row(
              children: [
                for (var c = 0; c < 7; c++)
                  Expanded(child: (w * 7 + c - lead) < 0 || (w * 7 + c - lead) >= count ? SizedBox(height: 46.h) : _cell(DateTime(month.year, month.month, w * 7 + c - lead + 1))),
              ],
            ),
          SizedBox(height: 8.h),
          Wrap(
            spacing: 10.w,
            runSpacing: 4.h,
            alignment: WrapAlignment.center,
            children: [
              for (final k in kinds.keys)
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    _dot(toneColors(kinds[k]!).fg),
                    SizedBox(width: 4.w),
                    Text(_names[k]!, style: T.small.copyWith(fontSize: 10.sp, color: C.slate)),
                  ],
                ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _dot(Color color) => Container(width: 5.r, height: 5.r, decoration: BoxDecoration(color: color, shape: BoxShape.circle));

  Widget _cell(DateTime d) {
    final iso = isoOf(d), rows = rowsOn(iso);
    final off = rows.any((r) => r.isOff);
    final marks = [for (final k in kinds.keys) if (rows.any((r) => r.kind == k)) k];
    // a holiday or an exam day tints the whole date
    final tint = marks.contains('holiday') ? Tone.success : (marks.contains('exam') || marks.contains('paper') ? Tone.purple : null);
    final isToday = iso == today, isPicked = iso == picked;
    final label = [DateFormat('EEEE d MMMM').format(d), if (off) 'weekly off', for (final r in rows) if (!r.isOff) r.isPaper ? r.subject : r.name].join(', ');
    return Semantics(
      label: label,
      button: true,
      selected: isPicked,
      excludeSemantics: true,
      child: InkWell(
        key: ValueKey('day-$iso'),
        borderRadius: BorderRadius.circular(10.r),
        onTap: () => onPick(iso),
        child: Container(
          height: 46.h,
          margin: EdgeInsets.all(1.5.r),
          decoration: BoxDecoration(
            color: tint == null ? (off ? const Color(0xFFF1F5F9) : null) : toneColors(tint).bg,
            borderRadius: BorderRadius.circular(10.r),
            border: Border.all(color: isPicked ? C.primary : Colors.transparent, width: 1.5),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Container(
                width: 24.r,
                height: 24.r,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: isToday ? C.primary : null, shape: BoxShape.circle),
                child: Text('${d.day}', style: T.small.copyWith(fontWeight: isToday || marks.isNotEmpty ? FontWeight.w700 : FontWeight.w500, color: isToday ? Colors.white : (off && tint == null ? C.slate : null))),
              ),
              SizedBox(height: 2.h),
              SizedBox(
                height: 5.r,
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    for (final k in marks.take(4)) Padding(padding: EdgeInsets.symmetric(horizontal: 1.w), child: _dot(toneColors(kinds[k]!).fg)),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
