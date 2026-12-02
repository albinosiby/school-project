import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../../attendance/models/attendance_models.dart';
import '../../../family/models/family_models.dart';
import '../../models/home_models.dart';

/// Today's status and attendance label of the selected child, with its tone.
(String, Tone) todayStatus(HomeSummary s) {
  final r = s.attendanceToday;
  if (!s.isSchoolDay) return ('No School Today', Tone.neutral);
  if (r == null) return ('Not Marked Yet', Tone.neutral);
  return switch (r.status) {
    AttendanceStatus.present => ('Present Today', Tone.success),
    AttendanceStatus.late => ('Late Today', Tone.warning),
    AttendanceStatus.halfDay => ('Half Day', Tone.purple),
    AttendanceStatus.absent => ('Absent Today', Tone.danger),
    AttendanceStatus.leave => ('On Leave', Tone.brand),
    AttendanceStatus.holiday => ('Holiday', Tone.neutral),
  };
}

/// Child hero / status card (the parent's counterpart of the teacher's "My attendance" card): who is shown,
/// today's attendance with the RFID gate entry, and the term attendance against the school minimum.
class HomeChildCard extends StatelessWidget {
  const HomeChildCard({super.key, required this.child, required this.summary});
  final Child child;
  final HomeSummary summary;

  @override
  Widget build(BuildContext context) {
    final (label, tone) = todayStatus(summary);
    final gate = summary.gateEntry;
    final avg = summary.termAttendance;
    final min = summary.minimumAttendance;
    final ok = avg >= min;
    final minLabel = min.toStringAsFixed(min == min.roundToDouble() ? 0 : 1);
    void attendance() => context.go(RoutePaths.academicsSection('attendance'));
    return AppCard(
      radius: R.xl,
      padding: EdgeInsets.all(14.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Semantics(
            button: true,
            label: '${child.name}, class ${child.className}, roll ${child.rollNo}. Open student profile',
            excludeSemantics: true,
            child: InkWell(
              key: const Key('home-child-trigger'),
              borderRadius: BorderRadius.circular(R.md),
              onTap: () => context.push(RoutePaths.studentProfile),
              child: Row(
                children: [
                  Avatar(child.name, size: 46),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(child.name, style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
                        Text('Class ${child.className} • Roll #${child.rollNo}', style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
                      ],
                    ),
                  ),
                  Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
                ],
              ),
            ),
          ),
          SizedBox(height: 12.h),
          Divider(height: 1, color: C.border),
          SizedBox(height: 12.h),
          InkWell(
            onTap: attendance,
            borderRadius: BorderRadius.circular(R.md),
            child: Row(
              children: [
                IconTile(Icons.how_to_reg_outlined, size: 38, tone: tone),
                SizedBox(width: 10.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text("TODAY'S ATTENDANCE", style: T.capsMuted),
                      Text(label, style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                    ],
                  ),
                ),
                Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
              ],
            ),
          ),
          SizedBox(height: 12.h),
          Row(
            children: [
              Expanded(child: _Box('GATE ENTRY', gate == null ? '--:--' : fmtMinute(gate.at.hour * 60 + gate.at.minute))),
              SizedBox(width: 8.w),
              Expanded(child: _Box('GATE', gate == null ? (summary.isSchoolDay ? 'Not yet' : 'Holiday') : gate.gate)),
              SizedBox(width: 8.w),
              Expanded(
                child: _Box(
                  'TERM',
                  '${avg.toStringAsFixed(1)}%',
                  valueKey: const Key('home-term-average'),
                  color: ok ? C.primary : C.danger,
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          AppProgress(avg / 100, height: 6, tone: ok ? Tone.brand : Tone.danger),
          SizedBox(height: 6.h),
          Text(
            gate != null
                ? 'Gate entry verified via RFID Badge • ${ok ? 'meets the $minLabel% minimum' : 'below the $minLabel% minimum'}'
                : (ok ? 'Term attendance meets the $minLabel% minimum' : 'Term attendance is below the $minLabel% minimum'),
            style: T.small.copyWith(color: ok ? C.slate : C.danger),
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
          ),
        ],
      ),
    );
  }
}

class _Box extends StatelessWidget {
  const _Box(this.label, this.value, {this.color, this.valueKey});
  final String label, value;
  final Color? color;
  final Key? valueKey;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 8.h),
    decoration: BoxDecoration(
      color: C.surface,
      borderRadius: BorderRadius.circular(R.md),
      border: Border.all(color: C.border),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: T.capsMuted.copyWith(fontSize: 9.5.sp), maxLines: 1, overflow: TextOverflow.ellipsis),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(value, key: valueKey, style: T.bodyStrong.copyWith(color: color ?? C.ink)),
        ),
      ],
    ),
  );
}
