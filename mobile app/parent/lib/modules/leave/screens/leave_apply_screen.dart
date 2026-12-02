import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/models/family_models.dart';
import '../../home/screens/widgets/parent_page_scaffold.dart';
import '../bloc/leave_apply_bloc.dart';
import '../bloc/leave_overview_bloc.dart';
import '../models/leave_models.dart';
import 'leave_screen.dart' show leaveTone;
import 'widgets/leave_form_parts.dart';
import 'widgets/leave_slip_picker.dart';

/// Figma "1.2 Apply Leave": attendance impact, leave balances and the application form
/// (category, dates, reason, optional slip), submitted through the leave repository.
class LeaveApplyScreen extends StatelessWidget {
  const LeaveApplyScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider<LeaveApplyBloc>(
    create: (_) => getIt<LeaveApplyBloc>(),
    child: ParentPageScaffold(
      title: 'Apply Leave',
      fallbackRoute: RoutePaths.leave,
      body: ChildDataView<LeaveOverviewBloc, LeaveOverview>(
        create: () => getIt<LeaveOverviewBloc>(),
        refreshable: false,
        builder: (context, ov, child) => _LeaveForm(overview: ov, child: child),
      ),
    ),
  );
}

/// Next Monday-Friday on or after [d].
DateTime nextSchoolDay(DateTime d) {
  var x = dateOnly(d);
  while (x.weekday > DateTime.friday) {
    x = DateTime(x.year, x.month, x.day + 1);
  }
  return x;
}

String academicYear(DateTime now) {
  final start = now.month >= 4 ? now.year : now.year - 1;
  return 'AY $start–${(start + 1) % 100}';
}

class _LeaveForm extends StatefulWidget {
  const _LeaveForm({required this.overview, required this.child});
  final LeaveOverview overview;
  final Child child;

  @override
  State<_LeaveForm> createState() => _LeaveFormState();
}

class _LeaveFormState extends State<_LeaveForm> {
  final _reason = TextEditingController();
  LeaveType _type = LeaveType.medical;
  late DateTime _from = nextSchoolDay(plusDays(1));
  late DateTime _to = _from;
  LeaveSlipFile? _attachment;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _pick(bool from) async {
    final d = await showDatePicker(
      context: context,
      initialDate: from ? _from : _to,
      firstDate: today(),
      lastDate: plusDays(180),
      helpText: from ? 'Leave starts' : 'Leave ends',
    );
    if (d == null) return;
    setState(() {
      if (from) {
        _from = d;
        if (_to.isBefore(d)) _to = d;
      } else {
        _to = d;
      }
    });
  }

  Future<void> _attach() async {
    const sources = {
      'Take a photo': LeaveSlipSource.camera,
      'Choose from gallery': LeaveSlipSource.gallery,
      'Browse files': LeaveSlipSource.pdf,
    };
    final s = await showPickSheet<String>(
      context,
      title: 'Attach a document',
      items: sources.keys.toList(),
      label: (s) => s,
      sub: (s) => switch (s) {
        'Take a photo' => 'Use the camera',
        'Choose from gallery' => 'JPG, PNG or HEIC',
        _ => 'PDF up to 10 MB',
      },
    );
    if (s == null || !mounted) return;
    LeaveSlipFile? file;
    try {
      file = await pickLeaveSlip(sources[s]!);
    } catch (_) {
      if (mounted)
        AppDialogs.showSnackBar(
          context,
          message:
              'Could not open the ${s == 'Browse files' ? 'files' : 'camera / photos'}.',
        );
      return;
    }
    if (file == null || !mounted) return;
    final problem = file.problem;
    if (problem != null) {
      AppDialogs.showSnackBar(context, message: problem);
      return;
    }
    setState(() => _attachment = file);
    AppDialogs.showSnackBar(context, message: 'Attached ${file.name}');
  }

  void _submit() {
    FocusScope.of(context).unfocus();
    context.read<LeaveApplyBloc>().add(
      LeaveApplyEvent(
        childId: widget.child.id,
        from: _from,
        to: _to,
        reason: _reason.text,
        type: _type,
        attachment: _attachment,
        daysLeft: widget.overview.left(_type.pool),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final ov = widget.overview;
    final child = widget.child;
    final days = _to.isBefore(_from) ? 0 : workingDaysBetween(_from, _to);
    final phone = context.select<FamilyBloc, String?>(
      (b) => b.state.guardian?.phone,
    );
    return BlocConsumer<LeaveApplyBloc, LeaveApplyState>(
      listener: (context, s) {
        if (s.status != ApplyStatus.success) return;
        AppDialogs.showSnackBar(
          context,
          message: 'Leave application sent to ${child.classTeacher}',
        );
        context.canPop() ? context.pop() : context.go(RoutePaths.leave);
      },
      builder: (context, s) => Column(
        children: [
          Expanded(
            child: ListView(
              padding: EdgeInsets.fromLTRB(S.page, 14.h, S.page, 24.h),
              children: [
                const LeaveCapsLabel('Available quota'),
                Row(
                  children: [
                    Expanded(
                      child: _QuotaCard(
                        label: 'Medical leave',
                        left: ov.left(LeavePool.medical),
                        color: C.primary,
                        selected: _type.pool == LeavePool.medical,
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Expanded(
                      child: _QuotaCard(
                        label: 'Casual leave',
                        left: ov.left(LeavePool.casual),
                        color: C.success,
                        selected: _type.pool == LeavePool.casual,
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 12.h),
                _ImpactCard(overview: ov, leaveDays: days),
                SizedBox(height: 12.h),
                AppCard(
                  radius: R.xl,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Row(
                        children: [
                          Expanded(child: Text('Leave Category', style: T.h3)),
                          Pill(
                            academicYear(DateTime.now()),
                            tone: Tone.neutral,
                          ),
                        ],
                      ),
                      SizedBox(height: 8.h),
                      Row(
                        children: [
                          for (final t in LeaveType.values) ...[
                            if (t.index > 0) SizedBox(width: 8.w),
                            Expanded(
                              child: _CategoryTile(
                                type: t,
                                selected: t == _type,
                                onTap: () => setState(() => _type = t),
                              ),
                            ),
                          ],
                        ],
                      ),
                      SizedBox(height: 16.h),
                      Text('Duration & Dates', style: T.h3),
                      SizedBox(height: 8.h),
                      Row(
                        children: [
                          Expanded(
                            child: LeaveDateBox(
                              key: const Key('leave-from'),
                              caption: 'FROM',
                              value: fmtDateShort(_from),
                              icon: Icons.event_rounded,
                              onTap: () => _pick(true),
                            ),
                          ),
                          SizedBox(width: 8.w),
                          Expanded(
                            child: LeaveDateBox(
                              key: const Key('leave-to'),
                              caption: 'TO',
                              value: fmtDateShort(_to),
                              icon: Icons.event_available_rounded,
                              onTap: () => _pick(false),
                            ),
                          ),
                        ],
                      ),
                      SizedBox(height: 8.h),
                      LeaveBanner(
                        icon: Icons.date_range_rounded,
                        tone: days == 0 ? Tone.warning : Tone.brand,
                        text: 'Mon – Fri only, weekends are not counted',
                        trailing: Pill(
                          days == 0
                              ? 'No school days'
                              : '$days Working Day${days == 1 ? '' : 's'}',
                          tone: days == 0 ? Tone.warning : Tone.brand,
                        ),
                      ),
                      LeaveFieldError(
                        s.errorFor(LeaveField.dates) ??
                            s.errorFor(LeaveField.balance),
                        key: const Key('leave-error-dates'),
                      ),
                      SizedBox(height: 16.h),
                      Row(
                        children: [
                          Expanded(
                            child: Text('Reason for Leave', style: T.h3),
                          ),
                          Flexible(
                            child: Text(
                              'To ${child.classTeacher}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: T.small,
                            ),
                          ),
                        ],
                      ),
                      SizedBox(height: 6.h),
                      TextField(
                        key: const Key('leave-reason'),
                        controller: _reason,
                        maxLines: 4,
                        maxLength: 300,
                        textCapitalization: TextCapitalization.sentences,
                        style: T.body.copyWith(color: C.ink),
                        decoration: InputDecoration(
                          hintText:
                              'Brief explanation for Class Teacher ${child.classTeacher} (e.g. Viral fever recovery, advised bed rest for 2 days by physician)',
                          hintMaxLines: 3,
                          errorText: s.errorFor(LeaveField.reason),
                        ),
                      ),
                      LeaveCapsLabel(
                        _type == LeaveType.medical
                            ? 'Medical Slip / Prescription'
                            : 'Supporting Document',
                        caps: false,
                        trailing: Text('(Optional)', style: T.small),
                      ),
                      if (_attachment == null)
                        LeaveAttachBox(
                          title: _type == LeaveType.medical
                              ? "Attach Doctor's Prescription / Slip"
                              : 'Attach an invitation or letter',
                          hint:
                              'A photo or PDF up to 10 MB, seen only by the class teacher and the school office',
                          onTap: _attach,
                        )
                      else
                        AppFileChip(
                          name: _attachment!.name,
                          size: _attachment!.sizeLabel,
                          sub: 'Uploaded when you submit',
                          tone: Tone.brand,
                          trailing: IconButton(
                            tooltip: 'Remove attachment',
                            icon: Icon(
                              Icons.close_rounded,
                              size: 20.r,
                              color: C.slate,
                            ),
                            onPressed: () => setState(() => _attachment = null),
                          ),
                        ),
                      LeaveFieldError(
                        s.errorFor(LeaveField.attachment),
                        key: const Key('leave-error-attachment'),
                      ),
                    ],
                  ),
                ),
                SizedBox(height: 12.h),
                AppCard(
                  radius: R.lg,
                  padding: EdgeInsets.all(12.r),
                  child: Row(
                    children: [
                      const IconTile(
                        Icons.phone_iphone_rounded,
                        size: 36,
                        tone: Tone.success,
                      ),
                      SizedBox(width: 10.w),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'VERIFIED PARENT CONTACT',
                              style: T.capsMuted.copyWith(fontSize: 10.sp),
                            ),
                            Text(phone ?? '—', style: T.bodyStrong),
                          ],
                        ),
                      ),
                      const Pill(
                        'Verified',
                        tone: Tone.success,
                        icon: Icons.verified_rounded,
                      ),
                    ],
                  ),
                ),
                _RecentLeave(overview: ov, child: child),
              ],
            ),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
            decoration: const BoxDecoration(
              color: C.bg,
              border: Border(top: BorderSide(color: C.border)),
            ),
            child: SafeArea(
              top: false,
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  LeaveFieldError(
                    s.errorFor(LeaveField.submit),
                    key: const Key('leave-error-submit'),
                  ),
                  if (s.errorFor(LeaveField.submit) != null)
                    SizedBox(height: 8.h),
                  AppButton(
                    'Submit Leave Application',
                    icon: Icons.send_rounded,
                    busy: s.status == ApplyStatus.submitting,
                    onPressed: _submit,
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

String fmtDateShort(DateTime d) => DateFormat('EEE, dd MMM').format(d);

/// One leave pool in the "Available quota" row (teacher quota card): days left and a progress bar.
class _QuotaCard extends StatelessWidget {
  const _QuotaCard({
    required this.label,
    required this.left,
    required this.color,
    required this.selected,
  });
  final String label;
  final int left;
  final Color color;

  /// The pool the chosen category draws from.
  final bool selected;

  @override
  Widget build(BuildContext context) => AnimatedContainer(
    duration: const Duration(milliseconds: 150),
    padding: EdgeInsets.all(12.r),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.lg),
      border: Border.all(
        color: selected ? color : C.border,
        width: selected ? 1.5 : 1,
      ),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: T.small,
              ),
            ),
            Container(
              width: 8.r,
              height: 8.r,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
          ],
        ),
        SizedBox(height: 4.h),
        FittedBox(
          fit: BoxFit.scaleDown,
          alignment: Alignment.centerLeft,
          child: Text(
            '$left Day${left == 1 ? '' : 's'} Left',
            style: T.stat.copyWith(fontSize: 19.sp),
          ),
        ),
      ],
    ),
  );
}

/// A leave category tile (teacher category grid): icon square and label; the chosen one is brand-filled.
class _CategoryTile extends StatelessWidget {
  const _CategoryTile({
    required this.type,
    required this.selected,
    required this.onTap,
  });
  final LeaveType type;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    label: type.label,
    excludeSemantics: true,
    child: InkWell(
      borderRadius: BorderRadius.circular(R.lg),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: EdgeInsets.symmetric(horizontal: 6.w, vertical: 10.h),
        decoration: BoxDecoration(
          color: selected ? C.primary : C.surface,
          borderRadius: BorderRadius.circular(R.lg),
          border: Border.all(color: selected ? C.primary : C.border),
        ),
        child: Column(
          children: [
            Container(
              width: 32.r,
              height: 32.r,
              decoration: BoxDecoration(
                color: selected ? Colors.white.withValues(alpha: .2) : C.bg,
                borderRadius: BorderRadius.circular(R.sm),
              ),
              child: Icon(
                type.icon,
                size: 18.r,
                color: selected ? Colors.white : C.slate,
              ),
            ),
            SizedBox(height: 6.h),
            Text(
              type.label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: T.smallStrong.copyWith(
                fontSize: 12.5.sp,
                color: selected ? Colors.white : C.ink,
              ),
            ),
          ],
        ),
      ),
    ),
  );
}

/// Attendance now and after this leave against the board minimum.
class _ImpactCard extends StatelessWidget {
  const _ImpactCard({required this.overview, required this.leaveDays});
  final LeaveOverview overview;
  final int leaveDays;

  @override
  Widget build(BuildContext context) {
    final cur = overview.currentPct;
    final proj = overview.projectedPct(leaveDays);
    final min = overview.minAttendance;
    final margin = proj - min;
    final safe = margin >= 0;
    String pct(double v) => '${v.toStringAsFixed(1)}%';
    return PanelCard(
      padding: EdgeInsets.all(16.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const IconTile(Icons.insights_rounded, size: 40),
              SizedBox(width: 10.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'CBSE Attendance Impact',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: T.h3,
                    ),
                    Text('Min ${min.round()}% required', style: T.small),
                  ],
                ),
              ),
              Pill(
                safe ? 'Safe' : 'At risk',
                tone: safe ? Tone.success : Tone.danger,
                dot: true,
              ),
            ],
          ),
          SizedBox(height: 14.h),
          Row(
            children: [
              Expanded(
                child: _ImpactStat(
                  label: 'Current',
                  value: pct(cur),
                  valueKey: const Key('leave-current-pct'),
                  color: C.primary,
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: _ImpactStat(
                  label: 'Projected',
                  value: pct(proj),
                  valueKey: const Key('leave-projected-pct'),
                  color: safe ? C.teal : C.danger,
                  caption: '-${(cur - proj).toStringAsFixed(1)}%',
                ),
              ),
            ],
          ),
          SizedBox(height: 12.h),
          LayoutBuilder(
            builder: (context, box) => Stack(
              clipBehavior: Clip.none,
              children: [
                AppProgress(proj / 100, tone: safe ? Tone.brand : Tone.danger),
                Positioned(
                  left: box.maxWidth * min / 100,
                  top: -2.h,
                  child: Container(width: 2, height: 12.h, color: C.danger),
                ),
              ],
            ),
          ),
          SizedBox(height: 8.h),
          Text(
            safe
                ? 'Safe zone: +${margin.toStringAsFixed(1)}% above the ${pct(min)} minimum'
                : 'Below the ${pct(min)} minimum by ${margin.abs().toStringAsFixed(1)}%',
            style: T.smallStrong.copyWith(color: safe ? C.teal : C.danger),
          ),
        ],
      ),
    );
  }
}

class _ImpactStat extends StatelessWidget {
  const _ImpactStat({
    required this.label,
    required this.value,
    required this.valueKey,
    required this.color,
    this.caption,
  });
  final String label, value;
  final Key valueKey;
  final Color color;
  final String? caption;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.md),
      border: Border.all(color: C.panelBorder),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label.toUpperCase(), style: T.capsMuted.copyWith(fontSize: 10.sp)),
        SizedBox(height: 2.h),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Flexible(
              child: FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(
                  value,
                  key: valueKey,
                  style: T.h1.copyWith(color: color),
                ),
              ),
            ),
            if (caption != null) ...[
              SizedBox(width: 6.w),
              Padding(
                padding: EdgeInsets.only(bottom: 3.h),
                child: Text(caption!, style: T.small),
              ),
            ],
          ],
        ),
      ],
    ),
  );
}

class _RecentLeave extends StatelessWidget {
  const _RecentLeave({required this.overview, required this.child});
  final LeaveOverview overview;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final r = overview.latest;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LeaveCapsLabel(
          'Recent Leave Record',
          caps: false,
          trailing: TextButton(
            onPressed: () => context.push(RoutePaths.leave),
            child: const Text('View all'),
          ),
        ),
        AppCard(
          radius: R.lg,
          child: r == null
              ? Text('No leave applied yet.', style: T.small)
              : Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${r.type.label} (${r.days} Day${r.days == 1 ? '' : 's'})',
                            style: T.bodyStrong,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                          ),
                          Text(
                            '${fmtDate(r.from, year: true)} • ${r.status == LeaveStatus.pending ? 'Awaiting ${child.classTeacher}' : '${r.status.label} by ${r.reviewer ?? child.classTeacher}'}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: T.small,
                          ),
                        ],
                      ),
                    ),
                    SizedBox(width: 8.w),
                    Pill(r.status.label, tone: leaveTone(r.status)),
                  ],
                ),
        ),
      ],
    );
  }
}
