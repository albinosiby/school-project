import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../../shared/widgets/crew_widgets.dart';
import '../../models/trip_models.dart';

/// One trip (Figma 2. Trips) in the parent app's card style: kind with its icon tile and status pill, the route,
/// four count boxes and, when [featured], the one primary action of the trip (checklist, start, open live trip).
class TripCard extends StatelessWidget {
  const TripCard({super.key, required this.trip, required this.onTap, this.featured = false});
  final Trip trip;
  final VoidCallback onTap;
  final bool featured;

  @override
  Widget build(BuildContext context) {
    final t = trip;
    final icon = t.kind == TripKind.pickup ? Icons.wb_sunny_rounded : Icons.wb_twilight_rounded;
    final arrived = t.kind == TripKind.pickup && t.isCompleted;
    return Semantics(
      container: true,
      label: '${t.kind.label} ${t.status.label}',
      child: AppCard(
        onTap: onTap,
        radius: R.xl,
        border: featured && t.isActive ? C.success : C.border,
        padding: EdgeInsets.all(14.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                IconTile(icon, size: 44, tone: t.isActive ? Tone.success : t.isCompleted ? Tone.brand : Tone.warning),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(t.kind.label, style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                      Text(
                        [t.routeName.isEmpty ? t.bus : t.routeName, if (t.date.isNotEmpty) fmtTripDate(t.date)].join(' • '),
                        style: T.small,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                Pill(t.status.label, tone: tripTone(t.status), dot: t.isActive),
              ],
            ),
            SizedBox(height: 12.h),
            Row(
              children: [
                Expanded(child: _Metric('STUDENTS', '${t.total}')),
                SizedBox(width: 8.w),
                Expanded(child: _Metric(arrived ? 'ARRIVED' : 'BOARDED', '${arrived ? t.dropped : t.boarded}', color: C.successDark)),
                SizedBox(width: 8.w),
                Expanded(child: _Metric('ABSENT', '${t.absent}', color: t.absent > 0 ? C.danger : null)),
                SizedBox(width: 8.w),
                Expanded(
                  child: _Metric(
                    t.isCompleted ? 'ENDED' : t.isActive ? 'STARTED' : 'CHECKS',
                    t.isCompleted ? clock(t.endedAt) : t.isActive ? clock(t.startedAt) : '${t.checklist.done}/6',
                  ),
                ),
              ],
            ),
            if (featured && !t.isCompleted) ...[
              SizedBox(height: 12.h),
              AppButton(
                t.isActive ? 'Open live trip' : t.needsChecklist ? 'Start pre-trip checklist' : 'Start ${t.kind.short.toLowerCase()} trip',
                icon: t.isActive ? Icons.sensors_rounded : t.needsChecklist ? Icons.checklist_rounded : Icons.play_arrow_rounded,
                onPressed: onTap,
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Caps label over a value, as in the parent home's boxes.
class _Metric extends StatelessWidget {
  const _Metric(this.label, this.value, {this.color});
  final String label, value;
  final Color? color;
  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 8.h),
    decoration: BoxDecoration(color: C.surface, borderRadius: BorderRadius.circular(R.md), border: Border.all(color: C.border)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: T.capsMuted.copyWith(fontSize: 9.5.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
        FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: T.bodyStrong.copyWith(color: color ?? C.ink), maxLines: 1)),
      ],
    ),
  );
}

/// "2026-10-31" -> "Fri, 31 Oct".
String fmtTripDate(String iso) {
  final d = DateTime.tryParse(iso);
  if (d == null) return iso;
  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${days[d.weekday - 1]}, ${d.day} ${months[d.month - 1]}';
}

/// "2018-04-02" -> "Apr 2018".
String fmtMonthYear(String iso) {
  final d = DateTime.tryParse(iso);
  if (d == null) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return '${months[d.month - 1]} ${d.year}';
}
