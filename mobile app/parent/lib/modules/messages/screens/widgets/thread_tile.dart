import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../../../utils/helpers/date_helper.dart';
import '../../models/message_models.dart';
import 'contact_avatar.dart';

/// One conversation row of the Messages list, in the teacher app's messenger style: a full-width row with
/// the avatar, name and time, a role line with a coloured dot, the last message and an unread count.
/// Unread rows are tinted; rows are separated by hairlines by the list.
class ThreadTile extends StatelessWidget {
  const ThreadTile({
    super.key,
    required this.thread,
    required this.onTap,
    this.onLongPress,
  });
  final MessageThread thread;
  final VoidCallback onTap;
  final VoidCallback? onLongPress;

  @override
  Widget build(BuildContext context) {
    final t = thread;
    final unread = t.unread > 0;
    final tone = toneColors(toneOfKind(t.kind));
    final detail = [
      if (t.subtitle.isNotEmpty) t.subtitle,
      ?t.subject,
    ].join(' • ');
    return Semantics(
      button: true,
      label:
          '${t.teacher}, ${t.role}${unread ? ', ${t.unread} unread' : ''}${t.pinned ? ', pinned' : ''}',
      onLongPressHint: 'Conversation options',
      excludeSemantics: true,
      child: Material(
        color: unread ? C.primarySoft.withValues(alpha: .55) : C.bg,
        child: InkWell(
          onTap: onTap,
          onLongPress: onLongPress,
          child: Padding(
            padding: EdgeInsets.fromLTRB(S.page, 12.h, S.page, 12.h),
            child: Row(
              children: [
                ContactAvatar(
                  name: t.teacher,
                  kind: t.kind,
                  online: t.online,
                  verified: t.verified,
                ),
                SizedBox(width: 12.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          if (t.pinned)
                            Padding(
                              padding: EdgeInsets.only(right: 4.w),
                              child: Icon(
                                Icons.push_pin_rounded,
                                size: 13.r,
                                color: C.primary,
                              ),
                            ),
                          Expanded(
                            child: Row(
                              children: [
                                Flexible(
                                  child: Text(
                                    t.teacher,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: T.bodyStrong.copyWith(
                                      fontSize: 15.5.sp,
                                      fontWeight: unread
                                          ? FontWeight.w800
                                          : FontWeight.w600,
                                    ),
                                  ),
                                ),
                                if (t.verified &&
                                    t.kind == ContactKind.classTeacher)
                                  Padding(
                                    padding: EdgeInsets.only(left: 4.w),
                                    child: Icon(
                                      Icons.verified_rounded,
                                      size: 15.r,
                                      color: C.primary,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          SizedBox(width: 8.w),
                          Text(
                            relTime(t.lastAt),
                            style: T.small.copyWith(
                              fontSize: 11.sp,
                              color: unread ? C.primary : C.muted,
                              fontWeight: unread
                                  ? FontWeight.w700
                                  : FontWeight.w500,
                            ),
                          ),
                        ],
                      ),
                      SizedBox(height: 3.h),
                      Row(
                        children: [
                          Container(
                            width: 6.r,
                            height: 6.r,
                            margin: EdgeInsets.only(right: 6.w),
                            decoration: BoxDecoration(
                              color: tone.fg,
                              shape: BoxShape.circle,
                            ),
                          ),
                          Flexible(
                            child: Text(
                              t.role,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: T.smallStrong.copyWith(
                                color: tone.fg,
                                fontSize: 11.5.sp,
                              ),
                            ),
                          ),
                          if (detail.isNotEmpty)
                            Expanded(
                              child: Text(
                                ' • $detail',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: T.small.copyWith(fontSize: 11.5.sp),
                              ),
                            ),
                        ],
                      ),
                      SizedBox(height: 3.h),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              t.lastMessage.replaceAll('\n', ' '),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: T.body.copyWith(
                                fontSize: 13.5.sp,
                                color: unread ? C.ink : C.slate,
                                fontWeight: unread
                                    ? FontWeight.w600
                                    : FontWeight.w400,
                              ),
                            ),
                          ),
                          if (unread)
                            Container(
                              key: ValueKey('unread-${t.id}'),
                              margin: EdgeInsets.only(left: 8.w),
                              constraints: BoxConstraints(minWidth: 22.r),
                              padding: EdgeInsets.symmetric(
                                horizontal: 6.w,
                                vertical: 3.h,
                              ),
                              decoration: BoxDecoration(
                                color: C.primary,
                                borderRadius: BorderRadius.circular(R.pill),
                              ),
                              child: Text(
                                '${t.unread}',
                                textAlign: TextAlign.center,
                                style: T.small.copyWith(
                                  color: Colors.white,
                                  fontWeight: FontWeight.w800,
                                  fontSize: 10.5.sp,
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
