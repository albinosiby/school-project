import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/link_launcher.dart';
import '../bloc/engage_notice.dart';
import '../bloc/meeting_requests_bloc.dart';
import '../bloc/meeting_requests_events.dart';
import '../bloc/meeting_requests_states.dart';
import '../models/meeting_request_models.dart';
import 'widgets/engage_widgets.dart';
import 'widgets/meet_actions.dart' show showLinkFallback;
import 'widgets/meeting_request_sheets.dart';

/// Meetings: parents' meeting requests (contract §13.7a). Requests to schedule or decline, upcoming meetings to
/// reschedule, cancel or mark done, and the past ones. Class-wide meetings (`pm_meetings`) open from the header.
class MeetingRequestsScreen extends StatelessWidget {
  const MeetingRequestsScreen({super.key});
  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<MeetingRequestsBloc>()..add(const MeetingRequestsStarted()),
    child: const NoticeListener<MeetingRequestsBloc, MeetingRequestsState>(child: _MeetingRequestsView()),
  );
}

class _MeetingRequestsView extends StatefulWidget {
  const _MeetingRequestsView();
  @override
  State<_MeetingRequestsView> createState() => _MeetingRequestsViewState();
}

class _MeetingRequestsViewState extends State<_MeetingRequestsView> {
  int _tab = 0;

  @override
  Widget build(BuildContext context) {
    final s = context.watch<MeetingRequestsBloc>().state;
    final now = DateTime.now();
    final pending = s.pending(now), upcoming = s.upcoming(now), past = s.past(now);
    final shown = switch (_tab) {
      1 => upcoming,
      2 => past,
      _ => pending,
    };
    return DetailScaffold(
      title: 'Meetings',
      subtitle: 'Parent meeting requests',
      actions: [
        IconButton(
          tooltip: 'Class meetings',
          icon: Icon(Icons.groups_2_outlined, size: 22.r, color: C.ink),
          onPressed: () => context.push(RoutePaths.classMeetings),
        ),
      ],
      fab: FloatingActionButton.extended(
        key: const ValueKey('meeting-new'),
        heroTag: 'meeting-new',
        backgroundColor: C.primary,
        foregroundColor: Colors.white,
        onPressed: () => _newMeeting(context),
        icon: Icon(Icons.edit_calendar_rounded, size: 22.r),
        label: Text('Schedule meeting', style: T.button),
      ),
      body: s.status != EngageStatus.loaded
          ? EngageStatusBody(
              status: s.status,
              error: s.error,
              onRetry: () => context.read<MeetingRequestsBloc>().add(const MeetingRequestsStarted()),
            )
          : Column(
              children: [
                // the tabs stay put while the cards scroll
                Padding(
                  padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 2.h),
                  child: AppIconSegmented(
                    labels: const ['Requests', 'Upcoming', 'Past'],
                    icons: const [
                      Icons.mark_email_unread_outlined,
                      Icons.event_available_outlined,
                      Icons.history_rounded,
                    ],
                    index: _tab,
                    badges: {0: pending.length},
                    onChanged: (i) => setState(() => _tab = i),
                  ),
                ),
                Expanded(
                  child: ListView(
                    // bottom room so the Schedule meeting button never covers the last card
                    padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 96.h),
                    children: [
                      if (shown.isEmpty)
                        AppEmptyState(
                          switch (_tab) {
                            1 => 'No upcoming meetings',
                            2 => 'No past meetings',
                            _ => 'No new requests',
                          },
                          hint: switch (_tab) {
                            1 => 'Meetings you schedule show here.',
                            2 => null,
                            _ => 'When a parent asks to meet you, the request shows here.',
                          },
                          icon: Icons.groups_outlined,
                        ),
                      for (final r in shown)
                        switch (_tab) {
                          1 => _UpcomingCard(r),
                          2 => _PastCard(r, now: now),
                          _ => _RequestCard(r, now: now),
                        },
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

// ---- actions -------------------------------------------------------------------------------------------------------

Future<void> _newMeeting(BuildContext context) async {
  final bloc = context.read<MeetingRequestsBloc>();
  final draft = await showNewMeetingSheet(context);
  if (draft != null) bloc.add(MeetingCreated(draft));
}

Future<void> _schedule(BuildContext context, MeetingRequest r) async {
  final bloc = context.read<MeetingRequestsBloc>();
  final draft = await showScheduleRequestSheet(context, r);
  if (draft != null) bloc.add(MeetingRequestScheduled(r.id, draft));
}

Future<void> _decline(BuildContext context, MeetingRequest r) async {
  final bloc = context.read<MeetingRequestsBloc>();
  final reason = await showMeetingTextSheet(
    context,
    title: 'Decline request',
    subtitle: '${r.parentName.isEmpty ? 'The parent' : r.parentName} will see your reason.',
    label: 'Reason',
    hint: 'e.g. Please meet the class teacher, who handles this',
    confirm: 'Decline',
    danger: true,
    validator: (v) => reasonError(v, empty: 'Tell the parent why you are declining'),
  );
  if (reason != null) bloc.add(MeetingRequestDeclined(r.id, reason));
}

Future<void> _cancel(BuildContext context, MeetingRequest r) async {
  final bloc = context.read<MeetingRequestsBloc>();
  final reason = await showMeetingTextSheet(
    context,
    title: 'Cancel meeting',
    subtitle: '${r.parentName.isEmpty ? 'The parent' : r.parentName} will see your reason.',
    label: 'Reason',
    hint: 'e.g. I am on exam duty at that time',
    confirm: 'Cancel meeting',
    danger: true,
    validator: (v) => reasonError(v, empty: 'Tell the parent why the meeting is cancelled'),
  );
  if (reason != null) bloc.add(MeetingRequestCancelled(r.id, reason));
}

Future<void> _complete(BuildContext context, MeetingRequest r) async {
  final bloc = context.read<MeetingRequestsBloc>();
  final minutes = await showMeetingTextSheet(
    context,
    title: 'Mark as done',
    subtitle: 'Notes are optional. If you add them, the parent sees them.',
    label: 'Notes for the parent (optional)',
    hint: 'What you agreed, next steps',
    confirm: 'Mark done',
    maxLength: kMinutesMax,
    validator: minutesError,
  );
  if (minutes != null) bloc.add(MeetingRequestCompleted(r.id, minutes: minutes));
}

Future<void> _openMeet(BuildContext context, MeetingRequest r) async {
  final ok = r.link.isNotEmpty && await launchExternal(Uri.parse(r.link));
  if (!ok && context.mounted) await showLinkFallback(context, r.link);
}

// ---- cards ---------------------------------------------------------------------------------------------------------

/// Student, class and parent on one header row, with an optional trailing pill.
class _Who extends StatelessWidget {
  const _Who(this.r, {this.trailing});
  final MeetingRequest r;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Row(
    children: [
      Avatar(r.studentName, size: 40),
      SizedBox(width: 10.w),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              [r.studentName, if (r.classLabel.isNotEmpty) r.classLabel].join(' • '),
              style: T.h3,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            Text(
              r.parentName.isEmpty ? 'Parent' : 'Parent: ${r.parentName}',
              style: T.small,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
      ),
      if (trailing != null) ...[SizedBox(width: 8.w), trailing!],
    ],
  );
}

/// Icon + text line.
class _Line extends StatelessWidget {
  const _Line(this.icon, this.text, {this.color, this.strong = false});
  final IconData icon;
  final String text;
  final Color? color;
  final bool strong;
  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(top: 8.h),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(icon, size: 16.r, color: color ?? C.slate),
        SizedBox(width: 8.w),
        Expanded(
          child: Text(text, style: (strong ? T.smallStrong : T.small).copyWith(color: color)),
        ),
      ],
    ),
  );
}

/// A quoted block of the parent's or teacher's words.
class _Quote extends StatelessWidget {
  const _Quote(this.caption, this.text);
  final String caption, text;
  @override
  Widget build(BuildContext context) => Container(
    width: double.infinity,
    margin: EdgeInsets.only(top: 10.h),
    padding: EdgeInsets.all(10.r),
    decoration: BoxDecoration(
      color: C.surface,
      borderRadius: BorderRadius.circular(R.md),
      border: Border.all(color: C.border),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(caption.toUpperCase(), style: T.capsMuted),
        SizedBox(height: 4.h),
        Text(text, style: T.body.copyWith(color: C.ink)),
      ],
    ),
  );
}

IconData _modeIcon(String mode) => mode == MeetingMode.virtual ? Icons.videocam_outlined : Icons.meeting_room_outlined;

class _RequestCard extends StatelessWidget {
  const _RequestCard(this.r, {required this.now});
  final MeetingRequest r;
  final DateTime now;
  @override
  Widget build(BuildContext context) => AppCard(
    margin: EdgeInsets.only(bottom: 12.h),
    padding: EdgeInsets.all(14.r),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        _Who(r, trailing: Pill(agoLabel(r.requestedAt, now), tone: Tone.warning)),
        _Line(_modeIcon(r.mode), 'Prefers ${MeetingMode.label(r.mode).toLowerCase()}'),
        if (r.preferred.isNotEmpty) _Line(Icons.schedule_rounded, 'Preferred: ${r.preferred}'),
        if (r.agenda.isNotEmpty) _Quote('Agenda', r.agenda),
        SizedBox(height: 12.h),
        Row(
          children: [
            Expanded(
              child: AppButton(
                'Decline',
                kind: BtnKind.outline,
                small: true,
                icon: Icons.close_rounded,
                onPressed: () => _decline(context, r),
              ),
            ),
            SizedBox(width: 10.w),
            Expanded(
              child: AppButton(
                'Schedule',
                small: true,
                icon: Icons.event_available_rounded,
                onPressed: () => _schedule(context, r),
              ),
            ),
          ],
        ),
      ],
    ),
  );
}

/// Date tile: "DEC" over "4".
class _DateTile extends StatelessWidget {
  const _DateTile(this.d);
  final DateTime d;
  static const _months = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  @override
  Widget build(BuildContext context) => Container(
    width: 48.r,
    padding: EdgeInsets.symmetric(vertical: 6.h),
    decoration: BoxDecoration(color: C.primarySoft, borderRadius: BorderRadius.circular(R.md)),
    child: Column(
      children: [
        Text(_months[d.month - 1], style: T.caps.copyWith(fontSize: 10.sp)),
        Text('${d.day}', style: T.h2.copyWith(color: C.primaryDark, height: 1.1)),
      ],
    ),
  );
}

class _UpcomingCard extends StatelessWidget {
  const _UpcomingCard(this.r);
  final MeetingRequest r;
  @override
  Widget build(BuildContext context) {
    final start = r.startAt!;
    return AppCard(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              _DateTile(start),
              SizedBox(width: 12.w),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      [r.studentName, if (r.classLabel.isNotEmpty) r.classLabel].join(' • '),
                      style: T.h3,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      '${meetingWhen(start).split(',').first} • ${meetingSpan(start, r.mins)}',
                      style: T.smallStrong.copyWith(color: C.primary),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    Text(
                      r.parentName.isEmpty ? 'Parent' : 'Parent: ${r.parentName}',
                      style: T.small,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ],
                ),
              ),
              SizedBox(width: 8.w),
              Pill(MeetingMode.label(r.mode), tone: r.isVirtual ? Tone.purple : Tone.success, icon: _modeIcon(r.mode)),
            ],
          ),
          if (r.isVirtual)
            _Line(Icons.link_rounded, r.link, color: C.primary)
          else
            _Line(Icons.place_outlined, r.room, strong: true),
          if (r.agenda.isNotEmpty) _Line(Icons.subject_rounded, r.agenda),
          if (r.note.isNotEmpty) _Quote('Your note to the parent', r.note),
          SizedBox(height: 12.h),
          if (r.isVirtual) ...[
            AppButton('Open Meet', small: true, icon: Icons.videocam_rounded, onPressed: () => _openMeet(context, r)),
            SizedBox(height: 8.h),
          ],
          Row(
            children: [
              Expanded(
                child: AppButton(
                  'Reschedule',
                  kind: BtnKind.outline,
                  small: true,
                  onPressed: () => _schedule(context, r),
                ),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: AppButton('Cancel', kind: BtnKind.ghost, small: true, onPressed: () => _cancel(context, r)),
              ),
              SizedBox(width: 8.w),
              Expanded(
                child: AppButton('Mark done', kind: BtnKind.soft, small: true, onPressed: () => _complete(context, r)),
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PastCard extends StatelessWidget {
  const _PastCard(this.r, {required this.now});
  final MeetingRequest r;
  final DateTime now;
  @override
  Widget build(BuildContext context) {
    final passed = r.isScheduled; // in Past only when its time has gone by
    final (label, tone) = switch (r.status) {
      MeetingRequestStatus.completed => ('Done', Tone.success),
      MeetingRequestStatus.declined => ('Declined', Tone.danger),
      MeetingRequestStatus.cancelled => (r.cancelledBy == 'parent' ? 'Cancelled by parent' : 'Cancelled', Tone.neutral),
      _ => ('Time passed', Tone.warning),
    };
    final start = r.startAt;
    return AppCard(
      margin: EdgeInsets.only(bottom: 12.h),
      padding: EdgeInsets.all(14.r),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _Who(r, trailing: Pill(label, tone: tone)),
          if (start != null)
            _Line(
              _modeIcon(r.mode),
              '${meetingWhen(start)} • ${MeetingMode.label(r.mode)}'
              '${!r.isVirtual && r.room.isNotEmpty ? ' • ${r.room}' : ''}',
            )
          else
            _Line(Icons.mark_email_read_outlined, 'Requested ${agoLabel(r.requestedAt, now).toLowerCase()}'),
          if (r.agenda.isNotEmpty) _Line(Icons.subject_rounded, r.agenda),
          if (r.declineReason.isNotEmpty) _Quote('Your reason', r.declineReason),
          if (r.cancelReason.isNotEmpty)
            _Quote(r.cancelledBy == 'parent' ? 'Parent\'s reason' : 'Your reason', r.cancelReason),
          if (r.minutes.isNotEmpty) _Quote('Notes shared with the parent', r.minutes),
          if (passed) ...[
            SizedBox(height: 12.h),
            AppButton(
              'Mark done',
              kind: BtnKind.soft,
              small: true,
              icon: Icons.task_alt_rounded,
              onPressed: () => _complete(context, r),
            ),
          ],
        ],
      ),
    );
  }
}
