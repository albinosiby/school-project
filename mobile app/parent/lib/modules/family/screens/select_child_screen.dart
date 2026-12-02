import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../core/bloc/child_data_bloc.dart' show LoadStatus;
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../auth/screens/widgets/auth_page.dart';
import '../../auth/screens/widgets/school_contact.dart';
import '../../institutions/models/institution.dart';
import '../../institutions/repositories/institution_repository_interface.dart';
import '../../institutions/screens/widgets/school_tile.dart';
import '../bloc/family_bloc.dart';
import '../models/family_models.dart';

/// "Who are you checking on?": pick the child to follow, right after signing in and from the child switcher.
/// One tap on a child opens the app for that child.
class SelectChildScreen extends StatelessWidget {
  const SelectChildScreen({super.key, this.switching = false});

  /// Opened from inside the app (child switcher, profile): back button, the current child marked, and picking a
  /// child returns to where it was opened. Otherwise it is the step right after sign-in and opens Home.
  final bool switching;

  /// Avatar colours, one per child in order, so siblings are easy to tell apart.
  static const _tones = [Tone.brand, Tone.purple, Tone.success, Tone.warning];

  void _open(BuildContext context, Child child) {
    context.read<FamilyBloc>().add(SelectChild(child.id));
    AppDialogs.showSnackBar(context, message: 'Now showing ${child.name}');
    // after sign-in the page below is the public sign-in page, and going back there would bounce straight here again
    if (switching && context.canPop()) {
      context.pop();
    } else {
      context.go(RoutePaths.home);
    }
  }

  @override
  Widget build(BuildContext context) => BlocBuilder<FamilyBloc, FamilyState>(
    builder: (context, family) {
      final children = family.children;
      final firstName = family.guardian?.name.trim().split(' ').first ?? '';
      return AuthPage(
        children: [
          if (switching)
            const AppFlowHeader('Switch student', showBack: true)
          else
            AuthHeader(
              title: firstName.isEmpty ? 'Welcome' : 'Hi, $firstName',
              subtitle: 'Who are you checking on today?',
            ),
          SizedBox(height: switching ? 8.h : 4.h),
          if (switching) ...[Text('Who are you checking on?', style: T.title), SizedBox(height: 4.h)],
          Text('Tap a child to see their day. You can switch anytime from the home screen.', style: T.small),
          SizedBox(height: 16.h),
          if (getIt<IInstitutionRepository>().chosen case final school?) ...[
            _SchoolStrip(school),
            SizedBox(height: 20.h),
          ],
          if (family.status == LoadStatus.error)
            AppErrorWidget(
              message: family.error ?? 'Could not load your family.',
              onRetry: () => context.read<FamilyBloc>().add(const LoadFamily()),
            )
          else if (children.isEmpty && family.status == LoadStatus.loading)
            Padding(
              padding: EdgeInsets.all(24.r),
              child: const Center(child: CircularProgressIndicator()),
            )
          else if (children.isEmpty)
            const AppEmptyState(
              'No children linked yet',
              hint: 'Your school has not linked a child to this account. Contact the school office below.',
              icon: Icons.family_restroom_rounded,
            )
          else ...[
            Text(children.length == 1 ? 'YOUR CHILD' : 'YOUR CHILDREN (${children.length})', style: T.capsMuted),
            SizedBox(height: 10.h),
            for (final (i, c) in children.indexed)
              Padding(
                padding: EdgeInsets.only(bottom: 12.h),
                child: _ChildCard(
                  child: c,
                  tone: _tones[i % _tones.length],
                  current: switching && c.id == family.selected?.id,
                  onTap: () => _open(context, c),
                ),
              ),
          ],
          SizedBox(height: 12.h),
          _MissingChild(onContact: () => callSchoolDesk(context, desk: 'the Registrar')),
        ],
      );
    },
  );
}

/// The school signed in to: logo, name and board, on a soft panel.
class _SchoolStrip extends StatelessWidget {
  const _SchoolStrip(this.school);
  final Institution school;

  @override
  Widget build(BuildContext context) => Container(
    key: const Key('select-child-school'),
    padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
    decoration: BoxDecoration(
      color: C.panel,
      borderRadius: BorderRadius.circular(R.lg),
      border: Border.all(color: C.panelBorder),
    ),
    child: Row(
      children: [
        SchoolLogo(school, size: 32),
        SizedBox(width: 10.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(school.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.bodyStrong),
              if (school.city.isNotEmpty)
                Text(school.city, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.small),
            ],
          ),
        ),
        if (school.board.isNotEmpty) ...[SizedBox(width: 8.w), Pill(school.board, tone: Tone.neutral)],
      ],
    ),
  );
}

/// One child: coloured avatar, name, class and roll number, class teacher. The whole card opens the child.
class _ChildCard extends StatelessWidget {
  const _ChildCard({required this.child, required this.tone, required this.current, required this.onTap});
  final Child child;
  final Tone tone;

  /// The child shown right now (only when switching from inside the app).
  final bool current;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = toneColors(tone);
    return Semantics(
      button: true,
      selected: current,
      label: '${child.name}, class ${child.className}${current ? ', showing now' : ''}',
      excludeSemantics: true,
      child: Material(
        color: current ? C.primarySoft : C.bg,
        borderRadius: BorderRadius.circular(R.xl),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          key: ValueKey('select-child-${child.id}'),
          onTap: onTap,
          child: Container(
            padding: EdgeInsets.all(14.r),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(R.xl),
              border: Border.all(color: current ? C.primary : C.border, width: current ? 1.5 : 1),
            ),
            child: Row(
              children: [
                Container(
                  padding: EdgeInsets.all(3.r),
                  decoration: BoxDecoration(shape: BoxShape.circle, color: colors.bg),
                  child: Avatar(child.name, size: 54, tone: tone),
                ),
                SizedBox(width: 14.w),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(child.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.h2),
                      SizedBox(height: 6.h),
                      Wrap(
                        spacing: 6.w,
                        runSpacing: 6.h,
                        children: [
                          _Fact(Icons.class_outlined, 'Class ${child.className}'),
                          if (child.rollNo > 0) _Fact(Icons.tag_rounded, 'Roll ${child.rollNo}'),
                        ],
                      ),
                      if (child.classTeacher.trim().isNotEmpty) ...[
                        SizedBox(height: 6.h),
                        Row(
                          children: [
                            Icon(Icons.person_outline_rounded, size: 14.r, color: C.muted),
                            SizedBox(width: 4.w),
                            Expanded(
                              child: Text(
                                child.classTeacher,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: T.small,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                SizedBox(width: 8.w),
                current
                    ? const Pill('Showing', dot: true)
                    : Container(
                        width: 34.r,
                        height: 34.r,
                        decoration: BoxDecoration(shape: BoxShape.circle, color: C.panel),
                        child: Icon(Icons.arrow_forward_rounded, size: 18.r, color: C.primary),
                      ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A small grey chip with an icon ("Class 5-A", "Roll 12").
class _Fact extends StatelessWidget {
  const _Fact(this.icon, this.text);
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 8.w, vertical: 3.h),
    decoration: BoxDecoration(color: C.panel, borderRadius: BorderRadius.circular(R.sm)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 13.r, color: C.slate),
        SizedBox(width: 4.w),
        Text(text, style: T.smallStrong.copyWith(color: C.slate)),
      ],
    ),
  );
}

/// "Child missing?" help at the end of the list.
class _MissingChild extends StatelessWidget {
  const _MissingChild({required this.onContact});
  final VoidCallback onContact;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.fromLTRB(14.w, 12.h, 6.w, 12.h),
    decoration: BoxDecoration(
      borderRadius: BorderRadius.circular(R.lg),
      border: Border.all(color: C.border),
    ),
    child: Row(
      children: [
        Icon(Icons.help_outline_rounded, size: 20.r, color: C.muted),
        SizedBox(width: 10.w),
        Expanded(child: Text("Child missing or details wrong? The school office can fix it.", style: T.small)),
        TextButton(
          key: const Key('select-child-contact'),
          onPressed: onContact,
          style: TextButton.styleFrom(
            minimumSize: Size(0, 44.h),
            padding: EdgeInsets.symmetric(horizontal: 8.w),
          ),
          child: Text('Contact', style: T.smallStrong.copyWith(color: C.primary)),
        ),
      ],
    ),
  );
}
