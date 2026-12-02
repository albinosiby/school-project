import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../../config/routes/routes.dart';
import '../../../../design_system/design_system.dart';
import '../../bloc/family_bloc.dart';
import '../../models/family_models.dart';

/// Compact child switcher: one pill with the selected child (avatar, first name, class). Tapping it opens
/// [showChildSwitcherSheet]; with a single child it still opens the sheet (profiles link).
/// [compact] (tab headers) is the bare pill; otherwise (top of pushed pages) the pill sits in a thin white bar.
class ChildSwitcher extends StatelessWidget {
  const ChildSwitcher({super.key, this.compact = false});
  final bool compact;

  @override
  Widget build(BuildContext context) => BlocBuilder<FamilyBloc, FamilyState>(
    buildWhen: (a, b) => a.selected != b.selected || a.children != b.children,
    builder: (context, state) {
      final c = state.selected;
      if (c == null || state.children.isEmpty) return const SizedBox.shrink();
      final many = state.children.length > 1;
      final pill = Semantics(
        button: true,
        label: 'Showing ${c.name}, class ${c.className}. ${many ? 'Switch child' : 'Student profiles'}',
        excludeSemantics: true,
        child: InkWell(
          key: const Key('child-pill'),
          borderRadius: BorderRadius.circular(R.pill),
          onTap: () => showChildSwitcherSheet(context),
          child: Container(
            constraints: BoxConstraints(maxWidth: 150.w),
            padding: EdgeInsets.fromLTRB(4.w, 4.h, 8.w, 4.h),
            decoration: BoxDecoration(
              color: C.primarySoft,
              borderRadius: BorderRadius.circular(R.pill),
              border: Border.all(color: C.primary.withValues(alpha: .25)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Avatar(c.name, size: 30),
                SizedBox(width: 6.w),
                Flexible(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        c.firstName,
                        style: T.smallStrong.copyWith(color: C.primary, height: 1.15),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                      Text(
                        c.className,
                        style: T.small.copyWith(fontSize: 10.sp, height: 1.15),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ],
                  ),
                ),
                SizedBox(width: 2.w),
                Icon(Icons.expand_more_rounded, size: 18.r, color: C.primary),
              ],
            ),
          ),
        ),
      );
      if (compact) return pill;
      return Container(
        width: double.infinity,
        padding: EdgeInsets.fromLTRB(S.page, 8.h, S.page, 8.h),
        decoration: const BoxDecoration(
          color: C.bg,
          border: Border(bottom: BorderSide(color: C.border)),
        ),
        child: Row(
          children: [
            Text('Showing', style: T.small),
            SizedBox(width: 8.w),
            Flexible(child: pill),
          ],
        ),
      );
    },
  );
}

/// Bottom sheet listing the guardian's children (tap to switch every tab to that child) and a link to
/// Select Student Profile.
Future<void> showChildSwitcherSheet(BuildContext context) {
  final family = context.read<FamilyBloc>();
  return showAppSheet<void>(
    context,
    title: 'Switch child',
    subtitle: 'Every tab shows the selected child.',
    useRootNavigator: true,
    builder: (sheet) => BlocProvider.value(
      value: family,
      child: BlocBuilder<FamilyBloc, FamilyState>(
        builder: (sheet, state) => Column(
          children: [
            AppCard(
              radius: R.xl,
              padding: EdgeInsets.zero,
              child: Column(
                children: [
                  for (var i = 0; i < state.children.length; i++) ...[
                    if (i > 0) Divider(height: 1, color: C.border, indent: 64.w),
                    _ChildRow(
                      child: state.children[i],
                      selected: state.children[i].id == state.selected?.id,
                      onTap: () {
                        family.add(SelectChild(state.children[i].id));
                        Navigator.of(sheet).pop();
                      },
                    ),
                  ],
                ],
              ),
            ),
            SizedBox(height: 12.h),
            AppButton(
              'Manage student profiles',
              key: const Key('switch-profile'),
              icon: Icons.swap_horiz_rounded,
              kind: BtnKind.outline,
              onPressed: () {
                Navigator.of(sheet).pop();
                context.push(RoutePaths.switchChild);
              },
            ),
          ],
        ),
      ),
    ),
  );
}

class _ChildRow extends StatelessWidget {
  const _ChildRow({required this.child, required this.selected, required this.onTap});
  final Child child;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: selected,
    label: 'Switch to ${child.name}, class ${child.className}',
    excludeSemantics: true,
    child: InkWell(
      key: ValueKey('child-chip-${child.id}'),
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.fromLTRB(14.w, 12.h, 14.w, 12.h),
        child: Row(
          children: [
            Avatar(child.name, size: 40, tone: selected ? Tone.brand : Tone.neutral),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(child.name, style: T.bodyStrong, maxLines: 1, overflow: TextOverflow.ellipsis),
                  Text(
                    'Class ${child.className} • Roll #${child.rollNo}',
                    style: T.small,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
            if (selected)
              const Pill('Viewing', tone: Tone.success, icon: Icons.check_rounded)
            else
              Icon(Icons.chevron_right_rounded, color: C.muted, size: 22.r),
          ],
        ),
      ),
    ),
  );
}
