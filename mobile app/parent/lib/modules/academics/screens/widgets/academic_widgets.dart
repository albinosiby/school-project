import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';

/// Building blocks shared by the Academics sections and the student profile, in the teacher app's style
/// (Assignments hero, count tabs, titled cards, coloured number stats).

const kMonthShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// Primary gradient hero: a big number with its label, an optional pill action, and up to three stats.
class AcademicHero extends StatelessWidget {
  const AcademicHero({
    super.key,
    required this.value,
    required this.label,
    this.valueKey,
    this.eyebrow,
    this.stats = const [],
    this.action,
    this.onAction,
    this.onTap,
  });
  final String value, label;
  final Key? valueKey;
  final String? eyebrow, action;
  final List<(String, String)> stats;
  final VoidCallback? onAction, onTap;

  @override
  Widget build(BuildContext context) {
    final r = BorderRadius.circular(R.xl);
    return Container(
      decoration: BoxDecoration(
        borderRadius: r,
        gradient: const LinearGradient(colors: [C.primary, C.primaryDark], begin: Alignment.topLeft, end: Alignment.bottomRight),
      ),
      child: Material(
        color: Colors.transparent,
        child: InkWell(
          borderRadius: r,
          onTap: onTap,
          child: Padding(
            padding: EdgeInsets.all(16.r),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (eyebrow != null) ...[
                  Text(eyebrow!.toUpperCase(), style: T.caps.copyWith(color: Colors.white70, fontSize: 10.5.sp)),
                  SizedBox(height: 6.h),
                ],
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Text(value, key: valueKey, style: T.stat.copyWith(color: Colors.white, fontSize: 34.sp, height: 1)),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: Padding(
                        padding: EdgeInsets.only(bottom: 3.h),
                        child: Text(label, style: T.bodyStrong.copyWith(color: Colors.white), maxLines: 2, overflow: TextOverflow.ellipsis),
                      ),
                    ),
                    if (action != null && onAction != null)
                      Material(
                        color: Colors.white,
                        borderRadius: BorderRadius.circular(R.pill),
                        child: InkWell(
                          borderRadius: BorderRadius.circular(R.pill),
                          onTap: onAction,
                          child: Padding(
                            padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 7.h),
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Text(action!, style: T.smallStrong.copyWith(color: C.primary)),
                                Icon(Icons.chevron_right_rounded, size: 18.r, color: C.primary),
                              ],
                            ),
                          ),
                        ),
                      ),
                  ],
                ),
                if (stats.isNotEmpty) ...[
                  SizedBox(height: 14.h),
                  Row(
                    children: [
                      for (var i = 0; i < stats.length; i++)
                        Expanded(
                          child: Container(
                            margin: EdgeInsets.only(right: i == stats.length - 1 ? 0 : 8.w),
                            padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
                            decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.14), borderRadius: BorderRadius.circular(R.md)),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(stats[i].$1, style: T.h3.copyWith(color: Colors.white), maxLines: 1, overflow: TextOverflow.ellipsis),
                                Text(stats[i].$2, style: T.small.copyWith(color: Colors.white70, fontSize: 11.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Tabs on a tinted track, each with its count above the label (teacher Assignments tabs).
class CountTabs<V> extends StatelessWidget {
  const CountTabs({super.key, required this.items, required this.value, required this.onChanged, this.keyPrefix = 'tab'});

  /// (value, label, count)
  final List<(V, String, int)> items;
  final V value;
  final ValueChanged<V> onChanged;
  final String keyPrefix;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.all(4.r),
    decoration: BoxDecoration(color: C.panel, borderRadius: BorderRadius.circular(R.lg)),
    child: Row(
      children: [
        for (final (v, label, count) in items)
          Expanded(
            child: Semantics(
              button: true,
              selected: v == value,
              label: '$label, $count',
              excludeSemantics: true,
              child: GestureDetector(
                key: ValueKey('$keyPrefix-$label'),
                behavior: HitTestBehavior.opaque,
                onTap: () => onChanged(v),
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 180),
                  padding: EdgeInsets.symmetric(vertical: 8.h),
                  decoration: BoxDecoration(
                    color: v == value ? C.bg : Colors.transparent,
                    borderRadius: BorderRadius.circular(R.md),
                    boxShadow: v == value ? [BoxShadow(color: Colors.black.withValues(alpha: 0.06), blurRadius: 6, offset: const Offset(0, 2))] : null,
                  ),
                  child: Column(
                    children: [
                      Text('$count', style: T.bodyStrong.copyWith(color: v == value ? C.primary : C.ink)),
                      Text(
                        label,
                        style: T.small.copyWith(fontSize: 11.sp, color: v == value ? C.primary : C.slate),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

/// "OVERDUE  2" group label above a run of cards.
class GroupLabel extends StatelessWidget {
  const GroupLabel(this.label, {super.key, this.count, this.color});
  final String label;
  final int? count;
  final Color? color;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 8.h, 2.w, 8.h),
    child: Row(
      children: [
        Text(label.toUpperCase(), style: T.capsMuted.copyWith(color: color)),
        if (count != null) ...[SizedBox(width: 6.w), Text('$count', style: T.capsMuted)],
      ],
    ),
  );
}

/// White card with a title row (and a text action), as on the teacher's student profile.
class TitledCard extends StatelessWidget {
  const TitledCard({super.key, required this.title, required this.child, this.action, this.onAction, this.trailing});
  final String title;
  final Widget child;
  final String? action;
  final VoidCallback? onAction;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 12.h),
    child: AppCard(
      radius: R.xl,
      padding: EdgeInsets.all(14.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text(title, style: T.h3)),
              ?trailing,
              if (action != null)
                InkWell(
                  borderRadius: BorderRadius.circular(R.sm),
                  onTap: onAction,
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: 4.w, vertical: 4.h),
                    child: Text(action!, style: T.smallStrong.copyWith(color: C.primary)),
                  ),
                ),
            ],
          ),
          SizedBox(height: 10.h),
          child,
        ],
      ),
    ),
  );
}

/// A coloured number over a small label (one of a row of stats).
class NumStat extends StatelessWidget {
  const NumStat(this.value, this.label, this.color, {super.key});
  final String value, label;
  final Color color;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Column(
      children: [
        Text(value, style: T.h2.copyWith(color: color)),
        Text(label, style: T.small.copyWith(fontSize: 11.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
      ],
    ),
  );
}

/// Day number over a short month, on a tinted block (assignment due dates, test dates).
class DateBlock extends StatelessWidget {
  const DateBlock({super.key, required this.date, this.tone = Tone.brand});
  final DateTime? date;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(tone);
    final d = date;
    return Container(
      width: 48.r,
      padding: EdgeInsets.symmetric(vertical: 6.h),
      decoration: BoxDecoration(color: c.bg, borderRadius: BorderRadius.circular(R.md)),
      child: Column(
        children: [
          Text(d == null ? '—' : '${d.day}', style: T.h2.copyWith(color: c.fg, height: 1.1)),
          Text(d == null ? '' : kMonthShort[d.month - 1].toUpperCase(), style: T.caps.copyWith(color: c.fg, fontSize: 10.sp)),
        ],
      ),
    );
  }
}

/// Muted one-line note inside a card.
class MutedNote extends StatelessWidget {
  const MutedNote(this.text, {super.key});
  final String text;
  @override
  Widget build(BuildContext context) => Text(text, style: T.small);
}
