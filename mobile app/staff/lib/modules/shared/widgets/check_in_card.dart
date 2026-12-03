import 'package:flutter/material.dart';
import '../../../design_system/design_system.dart';
import '../../../utils/helpers/clock.dart';
import '../../../utils/helpers/date_helper.dart';
import 'crew_widgets.dart' show InfoCell;

/// Tone of a check-in day status.
Tone dayTone(String status) => switch (status) {
  'Present' => Tone.success,
  'Late' => Tone.warning,
  'Leave' => Tone.purple,
  'Irregular' => Tone.warning,
  _ => Tone.danger,
};

/// Label of a day checked out before the role's check-out time (`earlyOut`).
const kLeftEarly = 'Left early';

/// Today's check-in card (office `staff_attendance` and helper `tr_crew_attendance` alike): the state, in / out times,
/// the deadline and one big action.
class CheckInCard extends StatelessWidget {
  const CheckInCard({
    super.key,
    required this.inTime,
    required this.outTime,
    required this.status,
    required this.checkInBy,
    required this.busy,
    required this.onCheckIn,
    required this.onCheckOut,
    this.earlyOut = false,
    this.doneNote = 'Have a good evening. The office sees your day in its attendance register.',
  });
  final String? inTime, outTime, status;
  final String checkInBy, doneNote;
  final bool busy;

  /// Checked out before the role's check-out time.
  final bool earlyOut;
  final VoidCallback onCheckIn, onCheckOut;

  bool get _in => (inTime ?? '').isNotEmpty;
  bool get _out => (outTime ?? '').isNotEmpty;

  @override
  Widget build(BuildContext context) => AppSurfaceCard(
    hero: true,
    color: C.panel,
    borderColor: C.panelBorder,
    semanticLabel: 'Today\'s check-in',
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(fmtDate(Clock.now(), year: true).toUpperCase(), style: T.capsMuted),
      SizedBox(height: 6.h),
      Row(children: [
        Expanded(child: Text(!_in ? 'Not checked in' : _out ? 'Day complete' : 'On duty', style: T.h1)),
        if (_in && status != null) Pill(status!, tone: dayTone(status!)),
        if (_out && earlyOut) ...[SizedBox(width: 6.w), const Pill(kLeftEarly, tone: Tone.warning)],
      ]),
      SizedBox(height: 12.h),
      Row(children: [
        Expanded(child: InfoCell('Check in', clock24(inTime), icon: Icons.login_rounded)),
        SizedBox(width: 8.w),
        Expanded(child: InfoCell('Check out', clock24(outTime), icon: Icons.logout_rounded)),
        SizedBox(width: 8.w),
        Expanded(child: InfoCell('On time by', clock24(checkInBy), icon: Icons.schedule_rounded)),
      ]),
      SizedBox(height: 12.h),
      if (!_in)
        AppButton('Check in now', key: const Key('check_in'), icon: Icons.login_rounded, busy: busy, onPressed: busy ? null : onCheckIn)
      else if (!_out)
        AppButton('Check out', key: const Key('check_out'), icon: Icons.logout_rounded, kind: BtnKind.outline, busy: busy, onPressed: busy ? null : onCheckOut)
      else
        Text(doneNote, style: T.small),
    ]),
  );
}

/// Snack bar helper for action results.
void showResult(BuildContext context, {String? error, String? done}) {
  final msg = error ?? done;
  if (msg == null) return;
  ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(behavior: SnackBarBehavior.floating, backgroundColor: error != null ? C.danger : C.ink, content: Text(msg)));
}
