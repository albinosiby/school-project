import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';

/// A message bubble in the teacher app's messenger style. Consecutive messages from the same side are grouped:
/// only the outer corners of a group are fully rounded, and the gap inside a group is small.
/// Own messages are brand-filled on the right with read ticks; the other side is white on the left.
class ChatBubble extends StatelessWidget {
  const ChatBubble({
    super.key,
    required this.text,
    required this.time,
    required this.mine,
    this.read = false,
    this.first = true,
    this.last = true,
    this.attachments = const [],
    this.media = false,
  });
  final String text, time;
  final bool mine, read;

  /// First / last message of a run from the same sender.
  final bool first, last;
  final List<Widget> attachments;

  /// The bubble holds a photo: tighter padding around it.
  final bool media;

  @override
  Widget build(BuildContext context) {
    final big = R.lg, small = 6.r;
    final radius = BorderRadius.only(
      topLeft: Radius.circular(mine || first ? big : small),
      topRight: Radius.circular(!mine || first ? big : small),
      bottomLeft: Radius.circular(mine || last ? big : small),
      bottomRight: Radius.circular(!mine || last ? big : small),
    );
    final maxWidth = MediaQuery.sizeOf(context).width * .78;
    final meta = mine ? Colors.white70 : C.muted;
    final inset = media ? 8.w : 0.0;
    return Padding(
      padding: EdgeInsets.only(top: first ? 8.h : 2.h, bottom: last ? 4.h : 0),
      child: Row(
        mainAxisAlignment: mine
            ? MainAxisAlignment.end
            : MainAxisAlignment.start,
        children: [
          Flexible(
            child: Container(
              constraints: BoxConstraints(maxWidth: maxWidth),
              padding: media
                  ? EdgeInsets.all(4.r)
                  : EdgeInsets.fromLTRB(12.w, 9.h, 12.w, 7.h),
              decoration: BoxDecoration(
                color: mine ? C.primary : C.bg,
                borderRadius: radius,
                boxShadow: [
                  BoxShadow(
                    color: C.ink.withValues(alpha: .04),
                    blurRadius: 4,
                    offset: const Offset(0, 1),
                  ),
                ],
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final a in attachments)
                    Padding(
                      padding: EdgeInsets.only(bottom: 6.h),
                      child: a,
                    ),
                  if (text.isNotEmpty)
                    Padding(
                      padding: EdgeInsets.symmetric(horizontal: inset),
                      child: Text(
                        text,
                        style: T.body.copyWith(
                          color: mine ? Colors.white : C.ink,
                          fontSize: 14.5.sp,
                          height: 1.35,
                        ),
                      ),
                    ),
                  SizedBox(height: 3.h),
                  Padding(
                    padding: EdgeInsets.fromLTRB(
                      inset,
                      0,
                      inset,
                      media ? 4.h : 0,
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          time,
                          style: T.small.copyWith(
                            color: meta,
                            fontSize: 10.5.sp,
                          ),
                        ),
                        if (mine) ...[
                          SizedBox(width: 4.w),
                          Icon(
                            read ? Icons.done_all_rounded : Icons.done_rounded,
                            size: 14.r,
                            color: meta,
                            semanticLabel: read ? 'Read' : 'Sent',
                          ),
                        ],
                      ],
                    ),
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

/// "Today", "Yesterday" or "Mon, 23 Nov" (with the year when it is not this year), centred between messages.
class ChatDayChip extends StatelessWidget {
  const ChatDayChip(this.day, {super.key});
  final DateTime day;

  static String label(DateTime d) {
    final rel = fmtDay(d);
    if (rel == 'Today' || rel == 'Yesterday') return rel;
    return DateFormat(
      d.year == DateTime.now().year ? 'EEE, d MMM' : 'd MMM yyyy',
    ).format(d);
  }

  @override
  Widget build(BuildContext context) => Center(
    child: Container(
      margin: EdgeInsets.symmetric(vertical: 12.h),
      padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 5.h),
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.pill),
        border: Border.all(color: C.border),
      ),
      child: Text(
        label(day),
        style: T.small.copyWith(fontWeight: FontWeight.w600),
      ),
    ),
  );
}
