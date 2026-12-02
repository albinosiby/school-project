import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';

/// One row of a [MoreGroup]: coloured icon tile, title, subtitle, optional status pill ("2 due", "1 live")
/// and a chevron (the teacher app's More rows).
class MoreRow extends StatelessWidget {
  const MoreRow({
    super.key,
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
    this.tone = Tone.brand,
    this.badge,
    this.badgeTone = Tone.neutral,
    this.danger = false,
  });
  final IconData icon;
  final String title, subtitle;
  final VoidCallback onTap;

  /// Colour of the icon tile.
  final Tone tone;

  /// Short live status shown as a pill; null hides it.
  final String? badge;
  final Tone badgeTone;

  /// Red title, no chevron (sign out).
  final bool danger;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    label: [title, subtitle, ?badge].join(', '),
    excludeSemantics: true,
    child: InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.fromLTRB(14.w, 12.h, 10.w, 12.h),
        child: Row(
          children: [
            IconTile(icon, tone: tone, size: 42),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: T.bodyStrong.copyWith(fontSize: 15.sp, color: danger ? C.danger : null),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  SizedBox(height: 2.h),
                  Text(subtitle, style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
                ],
              ),
            ),
            if (badge != null) ...[
              SizedBox(width: 8.w),
              ConstrainedBox(constraints: BoxConstraints(maxWidth: 130.w), child: Pill(badge!, tone: badgeTone)),
            ],
            if (!danger) ...[
              SizedBox(width: 4.w),
              Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
            ],
          ],
        ),
      ),
    ),
  );
}

/// A caps-titled card of [MoreRow]s separated by hairlines.
class MoreGroup extends StatelessWidget {
  const MoreGroup({super.key, required this.title, required this.rows});
  final String title;
  final List<Widget> rows;

  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Padding(
        padding: EdgeInsets.fromLTRB(4.w, 20.h, 4.w, 8.h),
        child: Semantics(header: true, child: Text(title.toUpperCase(), style: T.capsMuted)),
      ),
      AppCard(
        radius: R.xl,
        padding: EdgeInsets.zero,
        child: Column(
          children: [
            for (var i = 0; i < rows.length; i++) ...[
              if (i > 0) Divider(height: 1, color: C.border, indent: 68.w),
              rows[i],
            ],
          ],
        ),
      ),
    ],
  );
}
