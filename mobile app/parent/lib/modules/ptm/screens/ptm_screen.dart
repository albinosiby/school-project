import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import '../../../config/routes/routes.dart';
import '../../../core/widgets/child_data_view.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart';
import '../../../utils/services/link_launcher.dart';
import '../../family/models/family_models.dart';
import '../../family/screens/widgets/child_switcher.dart';
import '../../student/models/student_models.dart';
import '../../teachers/screens/widgets/contact_actions.dart';
import '../bloc/ptm_action_bloc.dart';
import '../bloc/ptm_bloc.dart';
import '../models/ptm_models.dart';
import 'widgets/ptm_request_sheet.dart';

/// Figma 5.5 "Parent Teacher Meeting": the parent requests a meeting, the teacher sets the time (data contract
/// §13.7a). Sections: Requests (waiting for the teacher), Upcoming (scheduled) and Past.
/// [teacherId] (from the Teachers list) opens the request sheet with that teacher selected.
class PtmScreen extends StatefulWidget {
  const PtmScreen({super.key, this.teacherId});
  final String? teacherId;

  @override
  State<PtmScreen> createState() => _PtmScreenState();
}

class _PtmScreenState extends State<PtmScreen> {
  late String? _pendingTeacher = widget.teacherId;

  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<PtmActionBloc>(),
    child: BlocListener<PtmActionBloc, PtmActionState>(
      listenWhen: (a, b) =>
          a.status != b.status &&
          (b.status == PtmActionStatus.success || (b.status == PtmActionStatus.failure && b.error != null)),
      listener: (context, s) {
        if (s.status == PtmActionStatus.failure) {
          AppDialogs.showSnackBar(context, message: s.error!, isError: true);
          return;
        }
        final msg = switch (s.action) {
          PtmAction.request => 'Request sent to ${s.meeting?.teacherName ?? 'the teacher'}',
          PtmAction.cancel => 'Cancelled. The teacher has been told.',
          _ => null,
        };
        if (msg != null) AppDialogs.showSnackBar(context, message: msg);
      },
      child: DetailScaffold(
        title: 'Meetings',
        subtitle: 'Parent-teacher meetings',
        fallbackRoute: RoutePaths.more,
        actions: const [HubHeaderActions()],
        body: ColoredBox(
          color: C.surface,
          child: Column(
            children: [
              const ChildSwitcher(),
              Expanded(
                child: ChildDataView<PtmBloc, PtmData>(
                  create: () => getIt<PtmBloc>(),
                  refreshable: false,
                  builder: (context, data, child) => _PtmBody(
                    data: data,
                    child: child,
                    openFor: _pendingTeacher,
                    onOpened: () => _pendingTeacher = null,
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _PtmBody extends StatefulWidget {
  const _PtmBody({required this.data, required this.child, this.openFor, required this.onOpened});
  final PtmData data;
  final Child child;
  final String? openFor;
  final VoidCallback onOpened;

  @override
  State<_PtmBody> createState() => _PtmBodyState();
}

class _PtmBodyState extends State<_PtmBody> {
  MeetingSection? _tab;

  @override
  void initState() {
    super.initState();
    final t = widget.openFor;
    if (t != null) {
      widget.onOpened();
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _request(teacherId: t);
      });
    }
  }

  void _request({String? teacherId}) =>
      showPtmRequestSheet(context, data: widget.data, childId: widget.child.id, teacherId: teacherId);

  static const _hint = 'Send a request and the teacher will set a time.';
  static const _all = 'all';
  static const _tabs = [null, MeetingSection.requests, MeetingSection.upcoming, MeetingSection.past];

  @override
  Widget build(BuildContext context) {
    final now = DateTime.now();
    final req = widget.data.requests(now);
    final up = widget.data.upcoming(now);
    final past = widget.data.past(now);
    final total = req.length + up.length + past.length;
    bool show(MeetingSection s, List<Meeting> list) => _tab == s || (_tab == null && list.isNotEmpty);
    return Column(
      children: [
        Expanded(
          child: RefreshIndicator(
            onRefresh: () async {
              context.read<PtmBloc>().add(const RefreshChildData());
              await Future<void>.delayed(const Duration(milliseconds: 400));
            },
            child: ListView(
              padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 24.h),
              children: [
                Row(
                  children: [
                    Expanded(
                      child: PtmStat(
                        value: req.length,
                        label: 'Requests',
                        icon: Icons.hourglass_top_rounded,
                        tone: Tone.warning,
                      ),
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: PtmStat(
                        value: up.length,
                        label: 'Upcoming',
                        icon: Icons.event_available_rounded,
                        tone: Tone.brand,
                      ),
                    ),
                    SizedBox(width: 10.w),
                    Expanded(
                      child: PtmStat(
                        value: past.length,
                        label: 'Past',
                        icon: Icons.task_alt_rounded,
                        tone: Tone.success,
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 14.h),
                AppSolidChips(
                  items: [for (final t in _tabs) t?.name ?? _all],
                  value: _tab?.name ?? _all,
                  labelOf: (t) => switch (t) {
                    'requests' => 'Requests (${req.length})',
                    'upcoming' => 'Upcoming (${up.length})',
                    'past' => 'Past (${past.length})',
                    _ => 'All ($total)',
                  },
                  onChanged: (t) => setState(() => _tab = MeetingSection.values.where((s) => s.name == t).firstOrNull),
                ),
                if (_tab == null && total == 0)
                  Padding(
                    padding: EdgeInsets.only(top: 20.h),
                    child: AppCard(
                      radius: R.xl,
                      child: AppEmptyState('No meetings yet', hint: _hint, icon: Icons.groups_2_outlined),
                    ),
                  ),
                if (show(MeetingSection.requests, req)) ...[
                  _SectionTitle('Requests', count: req.length, trailing: req.isEmpty ? null : 'Waiting for teachers'),
                  if (req.isEmpty)
                    AppCard(
                      radius: R.xl,
                      child: AppEmptyState('No open requests', hint: _hint, icon: Icons.hourglass_empty_rounded),
                    )
                  else
                    for (final m in req) _RequestCard(meeting: m, data: widget.data, child: widget.child),
                ],
                if (show(MeetingSection.upcoming, up)) ...[
                  _SectionTitle(
                    'Upcoming',
                    count: up.length,
                    trailing: up.isEmpty ? null : 'Next: ${DateFormat('MMM d').format(up.first.when)}',
                  ),
                  if (up.isEmpty)
                    AppCard(
                      radius: R.xl,
                      child: AppEmptyState('No upcoming meetings', hint: _hint, icon: Icons.event_busy_outlined),
                    )
                  else
                    for (final m in up) _UpcomingCard(meeting: m, data: widget.data, child: widget.child),
                ],
                if (show(MeetingSection.past, past)) ...[
                  _SectionTitle('Past', count: past.length, trailing: 'AY ${academicYearOf(now)}'),
                  if (past.isEmpty)
                    const AppCard(child: AppEmptyState('No past meetings', icon: Icons.history_rounded))
                  else
                    for (final m in past) _PastCard(meeting: m),
                ],
              ],
            ),
          ),
        ),
        SafeArea(
          top: false,
          child: Container(
            padding: EdgeInsets.fromLTRB(16.w, 10.h, 16.w, 12.h),
            decoration: const BoxDecoration(
              color: C.bg,
              border: Border(top: BorderSide(color: C.border)),
            ),
            child: AppButton('Request a Meeting', icon: Icons.add_rounded, onPressed: _request),
          ),
        ),
      ],
    );
  }
}

class _SectionTitle extends StatelessWidget {
  const _SectionTitle(this.title, {required this.count, this.trailing});
  final String title;
  final int count;
  final String? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 20.h, 2.w, 10.h),
    child: Row(
      children: [
        Flexible(
          child: Text(title, style: T.h3, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
        SizedBox(width: 8.w),
        Pill('$count', tone: Tone.neutral),
        const Spacer(),
        if (trailing != null) Text(trailing!, style: T.small),
      ],
    ),
  );
}

/// Grey box with a caption ("AGENDA", "TEACHER'S NOTE", "MEETING NOTES") and text.
class _TextBox extends StatelessWidget {
  const _TextBox(this.caption, this.text);
  final String caption, text;

  @override
  Widget build(BuildContext context) => Container(
    margin: EdgeInsets.only(top: 8.h),
    padding: EdgeInsets.fromLTRB(12.w, 10.h, 12.w, 10.h),
    decoration: BoxDecoration(
      color: C.surface,
      borderRadius: BorderRadius.circular(R.md),
      border: Border.all(color: C.border),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(caption, style: T.capsMuted.copyWith(fontSize: 10.sp)),
        SizedBox(height: 4.h),
        Text(
          text,
          style: T.body.copyWith(color: C.ink, fontSize: 13.sp),
        ),
      ],
    ),
  );
}

/// Card header: date block, title, teacher line and an optional status pill.
class _CardHead extends StatelessWidget {
  const _CardHead({required this.meeting, required this.date, required this.tone, this.pill});
  final Meeting meeting;
  final DateTime date;
  final Tone tone;
  final Widget? pill;

  @override
  Widget build(BuildContext context) {
    final m = meeting;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        PtmDateBlock(date, tone: tone),
        SizedBox(width: 12.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(m.title, style: T.h3, maxLines: 2, overflow: TextOverflow.ellipsis),
              SizedBox(height: 2.h),
              Text(
                [m.teacherName, m.teacherRole].where((s) => s.isNotEmpty).join(' • '),
                style: T.small,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
        if (pill != null) ...[SizedBox(width: 8.w), pill!],
      ],
    );
  }
}

/// Message + cancel actions under a request or an upcoming meeting.
class _CardActions extends StatelessWidget {
  const _CardActions({required this.meeting, required this.data, required this.child, required this.cancelLabel});
  final Meeting meeting;
  final PtmData data;
  final Child child;
  final String cancelLabel;

  Future<void> _cancel(BuildContext context) async {
    final m = meeting;
    final requested = m.status == MeetingStatus.requested;
    final ok = await AppDialogs.showConfirmDialog(
      context,
      title: requested ? 'Cancel this request?' : 'Cancel this meeting?',
      message: requested
          ? '${m.teacherName} will no longer see this request.'
          : '${m.teacherName} will be told that you cannot attend on ${fmtDate(m.when)}.',
      confirm: cancelLabel,
      danger: true,
    );
    if (!ok || !context.mounted) return;
    context.read<PtmActionBloc>().add(CancelPtm(childId: child.id, meetingId: m.id));
  }

  @override
  Widget build(BuildContext context) {
    final teacher = data.teacher(meeting.teacherId);
    return Row(
      children: [
        if (teacher != null)
          Expanded(
            child: TextButton.icon(
              onPressed: () =>
                  context.push(RoutePaths.chatWith(teacher.threadId, teacher: teacher.name, role: teacher.role)),
              icon: Icon(Icons.chat_bubble_outline_rounded, size: 18.r),
              label: const Text('Message'),
            ),
          ),
        Expanded(
          child: TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: C.danger),
            onPressed: () => _cancel(context),
            icon: Icon(Icons.event_busy_rounded, size: 18.r),
            label: Text(cancelLabel),
          ),
        ),
      ],
    );
  }
}

class _RequestCard extends StatelessWidget {
  const _RequestCard({required this.meeting, required this.data, required this.child});
  final Meeting meeting;
  final PtmData data;
  final Child child;

  @override
  Widget build(BuildContext context) {
    final m = meeting;
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _CardHead(meeting: m, date: m.requestedAt, tone: Tone.warning),
            SizedBox(height: 12.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                Pill('Requested', tone: Tone.warning, dot: true),
                Pill(
                  m.isVirtual ? 'Prefers online' : 'Prefers in person',
                  tone: m.isVirtual ? Tone.brand : Tone.purple,
                  icon: m.isVirtual ? Icons.videocam_outlined : Icons.apartment_rounded,
                ),
              ],
            ),
            SizedBox(height: 10.h),
            Text('Waiting for ${m.teacherName} to schedule', style: T.bodyStrong.copyWith(fontSize: 13.sp)),
            SizedBox(height: 6.h),
            PtmInfo(Icons.send_rounded, 'Sent ${fmtDate(m.requestedAt)}, ${fmtClock(m.requestedAt)}'),
            if (m.preferred != null) PtmInfo(Icons.schedule_rounded, 'Preferred: ${m.preferred}'),
            if (m.agenda.isNotEmpty) _TextBox('AGENDA', m.agenda),
            SizedBox(height: 4.h),
            _CardActions(meeting: m, data: data, child: child, cancelLabel: 'Cancel request'),
          ],
        ),
      ),
    );
  }
}

class _UpcomingCard extends StatelessWidget {
  const _UpcomingCard({required this.meeting, required this.data, required this.child});
  final Meeting meeting;
  final PtmData data;
  final Child child;

  Future<void> _join(BuildContext context) async {
    final m = meeting;
    if (!m.canJoinAt(DateTime.now())) {
      AppDialogs.showSnackBar(
        context,
        message: 'Join opens 10 minutes before the start (${fmtDate(m.start!)}, ${fmtClock(m.start!)}).',
      );
      return;
    }
    context.read<PtmActionBloc>().add(JoinPtm(childId: child.id, meetingId: m.id));
    final opened = await getIt<LinkLauncher>().open(m.link!);
    if (opened || !context.mounted) return;
    _copy(context, failed: true);
  }

  void _copy(BuildContext context, {bool failed = false}) {
    Clipboard.setData(ClipboardData(text: meeting.link!));
    AppDialogs.showSnackBar(
      context,
      message: failed ? 'Could not open Google Meet. Link copied: ${meeting.link}' : 'Meeting link copied',
    );
  }

  @override
  Widget build(BuildContext context) {
    final m = meeting;
    final start = m.when;
    final virtual = m.isVirtual;
    final soon = ptmSoonLabel(start);
    return Padding(
      padding: EdgeInsets.only(bottom: 12.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _CardHead(meeting: m, date: start, tone: Tone.brand),
            SizedBox(height: 12.h),
            Wrap(
              spacing: 6.w,
              runSpacing: 6.h,
              children: [
                if (soon.isNotEmpty) Pill(soon, tone: Tone.success, dot: true),
                Pill(
                  virtual ? 'Online' : 'In person',
                  tone: virtual ? Tone.brand : Tone.purple,
                  icon: virtual ? Icons.videocam_outlined : Icons.apartment_rounded,
                ),
              ],
            ),
            SizedBox(height: 10.h),
            PtmInfo(
              Icons.schedule_rounded,
              '${DateFormat('EEEE, d MMM').format(start)} • ${fmtClock(start)} – ${fmtClock(m.end ?? start)}'
              '${m.mins == null ? '' : ' (${m.mins} min)'}',
            ),
            PtmInfo(
              virtual ? Icons.link_rounded : Icons.place_outlined,
              virtual
                  ? (m.link == null
                        ? 'Google Meet (link to follow)'
                        : 'Google Meet • ${m.link!.replaceFirst('https://', '')}')
                  : 'In person • ${m.room ?? 'School office'}',
            ),
            if (m.note != null) _TextBox('TEACHER\'S NOTE', m.note!),
            if (m.agenda.isNotEmpty) _TextBox('AGENDA', m.agenda),
            if (virtual && m.link != null) ...[
              SizedBox(height: 12.h),
              AppButton('Join Google Meet', icon: Icons.videocam_rounded, onPressed: () => _join(context)),
              SizedBox(height: 8.h),
              AppButton(
                'Copy Meeting Link',
                icon: Icons.copy_rounded,
                kind: BtnKind.outline,
                onPressed: () => _copy(context),
              ),
            ],
            SizedBox(height: 4.h),
            _CardActions(meeting: m, data: data, child: child, cancelLabel: 'Cancel meeting'),
          ],
        ),
      ),
    );
  }
}

class _PastCard extends StatelessWidget {
  const _PastCard({required this.meeting});
  final Meeting meeting;

  @override
  Widget build(BuildContext context) {
    final m = meeting;
    final (label, tone, icon) = switch (m.status) {
      MeetingStatus.completed => ('Completed', Tone.brand, Icons.check_circle_rounded),
      MeetingStatus.declined => ('Declined', Tone.danger, null),
      MeetingStatus.cancelled => ('Cancelled', Tone.danger, null),
      _ => ('Ended', Tone.neutral, null),
    };
    final reason = switch (m.status) {
      MeetingStatus.declined => 'Declined by ${m.teacherName}${m.declineReason == null ? '' : ': ${m.declineReason}'}',
      MeetingStatus.cancelled =>
        '${m.cancelledByParent ? 'Cancelled by you' : 'Cancelled by ${m.teacherName}'}'
            '${m.cancelReason == null ? '' : ': ${m.cancelReason}'}',
      _ => null,
    };
    final where = m.start == null
        ? 'Requested ${fmtDate(m.requestedAt, year: true)}'
        : '${fmtDate(m.start!, year: true)}, ${fmtClock(m.start!)} • '
              '${m.isVirtual ? 'Google Meet' : 'In person${m.room == null ? '' : ', ${m.room}'}'}';
    return Padding(
      padding: EdgeInsets.only(bottom: 10.h),
      child: AppCard(
        radius: R.xl,
        padding: EdgeInsets.all(14.r),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            _CardHead(
              meeting: m,
              date: m.when,
              tone: tone == Tone.danger ? Tone.danger : Tone.neutral,
              pill: Pill(label, tone: tone, icon: icon),
            ),
            SizedBox(height: 8.h),
            PtmInfo(m.start == null ? Icons.send_rounded : Icons.schedule_rounded, where),
            if (reason != null)
              Padding(
                padding: EdgeInsets.only(top: 2.h),
                child: Text(reason, style: T.small.copyWith(color: C.ink)),
              ),
            if (m.agenda.isNotEmpty) _TextBox('AGENDA', m.agenda),
            if (m.minutes != null) _TextBox('MEETING NOTES', m.minutes!),
          ],
        ),
      ),
    );
  }
}

/// "Today", "Tomorrow", "In 3 days" (up to two weeks ahead), else empty.
String ptmSoonLabel(DateTime start, [DateTime? now]) {
  final n = now ?? DateTime.now();
  final diff = DateTime(start.year, start.month, start.day).difference(DateTime(n.year, n.month, n.day)).inDays;
  if (diff < 0) return '';
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Tomorrow';
  return diff <= 14 ? 'In $diff days' : '';
}

/// Day and month block on the left of a meeting card (teacher meetings).
class PtmDateBlock extends StatelessWidget {
  const PtmDateBlock(this.d, {super.key, required this.tone});
  final DateTime d;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(tone);
    return Container(
      width: 50.r,
      padding: EdgeInsets.symmetric(vertical: 7.h),
      decoration: BoxDecoration(
        color: tone == Tone.brand ? C.primarySoft : c.bg,
        borderRadius: BorderRadius.circular(R.md),
      ),
      child: Column(
        children: [
          Text('${d.day}', style: T.h2.copyWith(color: c.fg, height: 1.1)),
          Text(
            DateFormat('MMM').format(d).toUpperCase(),
            style: T.small.copyWith(color: c.fg, fontSize: 10.sp, fontWeight: FontWeight.w700),
          ),
        ],
      ),
    );
  }
}

/// Icon + one line of meeting detail.
class PtmInfo extends StatelessWidget {
  const PtmInfo(this.icon, this.text, {super.key});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 4.h),
    child: Row(
      children: [
        Icon(icon, size: 15.r, color: C.primary),
        SizedBox(width: 8.w),
        Expanded(
          child: Text(
            text,
            style: T.body.copyWith(color: C.ink, fontSize: 13.sp),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
        ),
      ],
    ),
  );
}

/// Count tile of the stats row (teacher meetings).
class PtmStat extends StatelessWidget {
  const PtmStat({super.key, required this.value, required this.label, required this.icon, required this.tone});
  final int value;
  final String label;
  final IconData icon;
  final Tone tone;

  @override
  Widget build(BuildContext context) {
    final c = toneColors(tone);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 10.h),
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.lg),
        border: Border.all(color: C.border),
      ),
      child: Row(
        children: [
          Container(
            width: 30.r,
            height: 30.r,
            decoration: BoxDecoration(
              color: tone == Tone.brand ? C.primarySoft : c.bg,
              borderRadius: BorderRadius.circular(R.sm),
            ),
            child: Icon(icon, size: 16.r, color: c.fg),
          ),
          SizedBox(width: 8.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text('$value', style: T.h3.copyWith(height: 1.1)),
                Text(
                  label,
                  style: T.small.copyWith(fontSize: 10.5.sp),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
