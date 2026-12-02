import 'package:school_sync/school_sync.dart' show PlatformAppVersionRepository;
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../constants/app_constants.dart';
import '../../../core/bloc/child_data_bloc.dart' show LoadStatus;
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../family/bloc/family_bloc.dart';
import '../../family/models/family_models.dart';
import '../bloc/profile_bloc.dart';
import '../models/guardian_profile.dart';
import 'widgets/guardian_avatar.dart';

/// Figma "6. Profile": guardian card, linked students and contact info (read only).
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) => BlocProvider(
    create: (_) => getIt<ProfileBloc>()..add(const LoadProfile()),
    child: const Scaffold(backgroundColor: C.surface, body: _ProfileBody()),
  );
}

class _ProfileBody extends StatefulWidget {
  const _ProfileBody();
  @override
  State<_ProfileBody> createState() => _ProfileBodyState();
}

class _ProfileBodyState extends State<_ProfileBody> {
  @override
  void initState() {
    super.initState();
    _loadAttendance(context.read<FamilyBloc>().state.children);
  }

  void _loadAttendance(List<Child> children) {
    if (children.isEmpty) return;
    context.read<ProfileBloc>().add(
      LoadChildAttendance([for (final c in children) c.id]),
    );
  }

  @override
  Widget build(BuildContext context) => BlocListener<FamilyBloc, FamilyState>(
    listenWhen: (a, b) => a.children != b.children,
    listener: (context, s) => _loadAttendance(s.children),
    child: BlocBuilder<ProfileBloc, ProfileState>(
      builder: (context, state) {
        final p = state.profile;
        if (p == null) {
          return state.status == LoadStatus.error
              ? AppErrorWidget(
                  message: state.error ?? 'Could not load your profile.',
                  onRetry: () =>
                      context.read<ProfileBloc>().add(const LoadProfile()),
                )
              : const AppLoading(rows: 4);
        }
        final pad = EdgeInsets.symmetric(horizontal: S.page);
        final children = context.watch<FamilyBloc>().state.children;
        final known = [for (final c in children) ?state.attendance[c.id]];
        final avg = known.isEmpty
            ? null
            : known.reduce((a, b) => a + b) / known.length;
        return ListView(
          padding: EdgeInsets.only(bottom: 40.h),
          children: [
            // hero with the stat strip overlapping its bottom edge (teacher profile)
            Stack(
              clipBehavior: Clip.none,
              children: [
                Padding(
                  padding: EdgeInsets.only(bottom: 30.h),
                  child: _Hero(profile: p),
                ),
                Positioned(
                  left: S.page,
                  right: S.page,
                  bottom: 0,
                  child: _StatStrip([
                    (
                      '${children.length}',
                      children.length == 1 ? 'Child' : 'Children',
                    ),
                    (
                      avg == null ? '—' : '${avg.toStringAsFixed(0)}%',
                      'Avg. attendance',
                    ),
                    (p.guardian.relation, 'Relation'),
                  ]),
                ),
              ],
            ),
            SizedBox(height: 16.h),
            Padding(
              padding: pad,
              child: _QuickActions([
                _QuickAction(
                  Icons.chat_bubble_outline_rounded,
                  'Messages',
                  'Teachers & office',
                  Tone.brand,
                  () => context.go(RoutePaths.messages),
                ),
                _QuickAction(
                  Icons.swap_horiz_rounded,
                  'Switch child',
                  'Select student',
                  Tone.purple,
                  () => context.push(RoutePaths.switchChild),
                ),
                _QuickAction(
                  Icons.account_balance_wallet_outlined,
                  'Fee payments',
                  'Dues & receipts',
                  Tone.success,
                  () => context.go(RoutePaths.fees),
                ),
                _QuickAction(
                  Icons.event_note_outlined,
                  'Leave',
                  'Apply & history',
                  Tone.warning,
                  () => context.push(RoutePaths.leave),
                ),
              ]),
            ),
            SizedBox(height: 18.h),
            Padding(
              padding: pad,
              child: _LinkedStudents(attendance: state.attendance),
            ),
            SizedBox(height: 8.h),
            Padding(
              padding: pad,
              child: const _Heading('Contact & guardian info'),
            ),
            Padding(
              padding: pad,
              child: _ContactCard(profile: p),
            ),
            SizedBox(height: 18.h),
            Padding(
              padding: pad,
              child: const AppSettingsGroup([_AppVersionRow()]),
            ),
          ],
        );
      },
    ),
  );
}

class _Heading extends StatelessWidget {
  const _Heading(this.title, {this.trailing});
  final String title;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.fromLTRB(2.w, 0, 2.w, 10.h),
    child: Row(
      children: [
        Expanded(child: Text(title, style: T.h3)),
        ?trailing,
      ],
    ),
  );
}

/// Brand gradient hero (teacher profile): back, title, the guardian avatar, name,
/// chips for the guardian role and the copyable parent ID, and the school.
class _Hero extends StatelessWidget {
  const _Hero({required this.profile});
  final GuardianProfile profile;

  @override
  Widget build(BuildContext context) {
    final g = profile.guardian;
    return Container(
      decoration: BoxDecoration(
        gradient: const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [C.primaryDark, C.primary],
        ),
        borderRadius: BorderRadius.vertical(
          bottom: Radius.circular(R.xxl + 8.r),
        ),
      ),
      child: Stack(
        children: [
          Positioned(right: -60.r, top: -40.r, child: _Ring(220.r)),
          Positioned(left: -70.r, bottom: 20.r, child: _Ring(180.r)),
          SafeArea(
            bottom: false,
            child: Padding(
              padding: EdgeInsets.fromLTRB(8.w, 4.h, 8.w, 46.h),
              child: Column(
                children: [
                  Row(
                    children: [
                      IconButton(
                        tooltip: 'Back',
                        onPressed: () => context.canPop()
                            ? context.pop()
                            : context.go(RoutePaths.more),
                        icon: Icon(
                          Icons.arrow_back_rounded,
                          color: Colors.white,
                          size: 24.r,
                        ),
                      ),
                      Expanded(
                        child: Text(
                          'Profile',
                          style: T.h2.copyWith(color: Colors.white),
                        ),
                      ),
                      SizedBox(width: 48.w),
                    ],
                  ),
                  SizedBox(height: 10.h),
                  Container(
                    padding: EdgeInsets.all(4.r),
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: Colors.white.withValues(alpha: .18),
                      border: Border.all(
                        color: Colors.white.withValues(alpha: .55),
                        width: 1.5,
                      ),
                    ),
                    child: Avatar(
                      g.name,
                      size: 96,
                      tone: photoTone(profile.photoStyle),
                    ),
                  ),
                  SizedBox(height: 12.h),
                  Text(
                    g.name,
                    style: T.title.copyWith(color: Colors.white),
                    textAlign: TextAlign.center,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  SizedBox(height: 12.h),
                  Wrap(
                    alignment: WrapAlignment.center,
                    spacing: 8.w,
                    runSpacing: 8.h,
                    children: [
                      _HeroChip(
                        'Primary guardian - ${g.relation}',
                        icon: Icons.verified_rounded,
                      ),
                      Semantics(
                        button: true,
                        label: 'Copy parent ID ${profile.parentId}',
                        excludeSemantics: true,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(R.pill),
                          onTap: () {
                            Clipboard.setData(
                              ClipboardData(text: profile.parentId),
                            );
                            AppDialogs.showSnackBar(
                              context,
                              message: 'Parent ID copied',
                            );
                          },
                          child: _HeroChip(
                            'ID: ${profile.parentId}',
                            icon: Icons.badge_outlined,
                            trailing: Icons.copy_rounded,
                          ),
                        ),
                      ),
                    ],
                  ),
                  SizedBox(height: 10.h),
                  Text(
                    AppConstants.schoolName,
                    style: T.small.copyWith(
                      color: Colors.white.withValues(alpha: .75),
                    ),
                    textAlign: TextAlign.center,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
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

class _Ring extends StatelessWidget {
  const _Ring(this.size);
  final double size;

  @override
  Widget build(BuildContext context) => IgnorePointer(
    child: Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        border: Border.all(
          color: Colors.white.withValues(alpha: .10),
          width: 28.r,
        ),
      ),
    ),
  );
}

class _HeroChip extends StatelessWidget {
  const _HeroChip(this.label, {required this.icon, this.trailing});
  final String label;
  final IconData icon;
  final IconData? trailing;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 6.h),
    decoration: BoxDecoration(
      color: Colors.white.withValues(alpha: .16),
      borderRadius: BorderRadius.circular(R.pill),
      border: Border.all(color: Colors.white.withValues(alpha: .25)),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 14.r, color: Colors.white),
        SizedBox(width: 6.w),
        Text(
          label,
          style: T.small.copyWith(
            color: Colors.white,
            fontWeight: FontWeight.w700,
          ),
        ),
        if (trailing != null) ...[
          SizedBox(width: 6.w),
          Icon(trailing, size: 13.r, color: Colors.white.withValues(alpha: .8)),
        ],
      ],
    ),
  );
}

/// White strip of stats overlapping the hero.
class _StatStrip extends StatelessWidget {
  const _StatStrip(this.stats);
  final List<(String, String)> stats;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(vertical: 14.h),
    decoration: BoxDecoration(
      color: C.bg,
      borderRadius: BorderRadius.circular(R.xl),
      border: Border.all(color: C.border),
      boxShadow: [
        BoxShadow(
          color: C.ink.withValues(alpha: .08),
          blurRadius: 18,
          offset: const Offset(0, 8),
        ),
      ],
    ),
    child: IntrinsicHeight(
      child: Row(
        children: [
          for (var i = 0; i < stats.length; i++) ...[
            if (i > 0) const VerticalDivider(width: 1, color: C.border),
            Expanded(
              child: Column(
                children: [
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    child: Text(
                      stats[i].$1,
                      style: T.h2.copyWith(fontWeight: FontWeight.w800),
                    ),
                  ),
                  SizedBox(height: 2.h),
                  Text(
                    stats[i].$2,
                    style: T.small.copyWith(fontSize: 11.sp),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    ),
  );
}

class _QuickAction {
  const _QuickAction(
    this.icon,
    this.title,
    this.subtitle,
    this.tone,
    this.onTap,
  );
  final IconData icon;
  final String title, subtitle;
  final Tone tone;
  final VoidCallback onTap;
}

/// Two-column grid of shortcut tiles.
class _QuickActions extends StatelessWidget {
  const _QuickActions(this.items);
  final List<_QuickAction> items;

  @override
  Widget build(BuildContext context) => Column(
    children: [
      for (var r = 0; r < items.length; r += 2) ...[
        if (r > 0) SizedBox(height: 10.h),
        Row(
          children: [
            Expanded(child: _QuickActionTile(items[r])),
            SizedBox(width: 10.w),
            Expanded(
              child: r + 1 < items.length
                  ? _QuickActionTile(items[r + 1])
                  : const SizedBox.shrink(),
            ),
          ],
        ),
      ],
    ],
  );
}

class _QuickActionTile extends StatelessWidget {
  const _QuickActionTile(this.a);
  final _QuickAction a;

  @override
  Widget build(BuildContext context) => AppCard(
    radius: R.lg,
    padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 12.h),
    onTap: a.onTap,
    child: Row(
      children: [
        IconTile(a.icon, tone: a.tone, size: 38),
        SizedBox(width: 10.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                a.title,
                style: T.bodyStrong.copyWith(fontSize: 13.5.sp),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
              Text(
                a.subtitle,
                style: T.small.copyWith(fontSize: 11.sp),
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

class _LinkedStudents extends StatelessWidget {
  const _LinkedStudents({required this.attendance});
  final Map<String, double> attendance;

  @override
  Widget build(BuildContext context) => BlocBuilder<FamilyBloc, FamilyState>(
    builder: (context, fam) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _Heading(
          'Linked students',
          trailing: Pill(
            '${fam.children.length} ${fam.children.length == 1 ? 'child' : 'children'}',
            tone: Tone.neutral,
          ),
        ),
        if (fam.children.isEmpty)
          const AppCard(
            child: AppEmptyState(
              'No children linked',
              hint: 'Please contact the school office.',
              icon: Icons.family_restroom_rounded,
            ),
          )
        else
          for (final c in fam.children)
            _ChildCard(
              child: c,
              selected: c.id == fam.selected?.id,
              attendance: attendance[c.id],
            ),
      ],
    ),
  );
}

class _ChildCard extends StatelessWidget {
  const _ChildCard({
    required this.child,
    required this.selected,
    this.attendance,
  });
  final Child child;
  final bool selected;
  final double? attendance;

  void _switch(BuildContext context) {
    context.read<FamilyBloc>().add(SelectChild(child.id));
    AppDialogs.showSnackBar(
      context,
      message: 'Now showing ${child.firstName}\'s updates',
    );
  }

  @override
  Widget build(BuildContext context) => Padding(
    padding: EdgeInsets.only(bottom: 10.h),
    child: AppCard(
      key: ValueKey('profile-child-${child.id}'),
      radius: R.lg,
      color: selected ? C.primarySoft : C.bg,
      border: selected ? C.primary.withValues(alpha: .4) : C.border,
      onTap: selected ? null : () => _switch(context),
      child: Row(
        children: [
          Avatar(
            child.name,
            size: 48,
            tone: selected ? Tone.brand : Tone.purple,
          ),
          SizedBox(width: 12.w),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        child.name,
                        style: T.h3,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    if (selected) ...[
                      SizedBox(width: 6.w),
                      const Pill('Active', tone: Tone.brand, dot: true),
                    ],
                  ],
                ),
                Text(
                  'Class ${child.className} - Roll #${child.rollNo}',
                  style: T.small,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
                if (attendance != null)
                  Text(
                    '${attendance!.toStringAsFixed(1)}% Attendance',
                    style: T.small.copyWith(
                      color: selected ? C.primary : C.slate,
                    ),
                  ),
              ],
            ),
          ),
          if (selected)
            Icon(
              Icons.check_circle_outline_rounded,
              color: C.primary,
              size: 24.r,
            )
          else
            AppButton(
              'Switch',
              small: true,
              expand: false,
              kind: BtnKind.soft,
              icon: Icons.swap_horiz_rounded,
              onPressed: () => _switch(context),
            ),
        ],
      ),
    ),
  );
}

class _ContactCard extends StatelessWidget {
  const _ContactCard({required this.profile});
  final GuardianProfile profile;

  @override
  Widget build(BuildContext context) {
    final g = profile.guardian;
    return AppSettingsGroup([
      _ContactRow(
        icon: Icons.phone_outlined,
        label: 'Mobile number',
        value: g.phone,
        trailing: profile.phoneVerified
            ? const Pill(
                'Verified',
                tone: Tone.brand,
                icon: Icons.check_circle_outline_rounded,
              )
            : const Pill('Unverified', tone: Tone.warning),
      ),
      _ContactRow(
        icon: Icons.mail_outline_rounded,
        label: 'Email address',
        value: g.email,
      ),
      _ContactRow(
        icon: Icons.location_on_outlined,
        label: 'Residential address',
        value: profile.address,
      ),
      _ContactRow(
        icon: Icons.contact_emergency_outlined,
        label: 'EMERGENCY CONTACT',
        value: '${profile.emergencyPhone} (${profile.emergencyRelation})',
        caption: profile.emergencyName,
        danger: true,
      ),
    ]);
  }
}

class _ContactRow extends StatelessWidget {
  const _ContactRow({
    required this.icon,
    required this.label,
    required this.value,
    this.caption,
    this.trailing,
    this.danger = false,
  });
  final IconData icon;
  final String label, value;
  final String? caption;
  final Widget? trailing;
  final bool danger;

  @override
  Widget build(BuildContext context) => Container(
    color: danger ? C.dangerSoft.withValues(alpha: .5) : null,
    padding: EdgeInsets.symmetric(horizontal: 16.w, vertical: 12.h),
    child: Row(
      children: [
        IconTile(icon, tone: danger ? Tone.danger : Tone.brand, size: 36),
        SizedBox(width: 12.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label,
                style: danger ? T.caps.copyWith(color: C.danger) : T.small,
              ),
              Text(
                value,
                style: T.bodyStrong,
                maxLines: 3,
                overflow: TextOverflow.ellipsis,
              ),
              if (caption != null) Text(caption!, style: T.small),
            ],
          ),
        ),
        if (trailing != null) ...[SizedBox(width: 8.w), trailing!],
      ],
    ),
  );
}

/// The installed app version as a plain row (teacher settings): no loading shimmer, "Checking…" until read.
class _AppVersionRow extends StatefulWidget {
  const _AppVersionRow();
  @override
  State<_AppVersionRow> createState() => _AppVersionRowState();
}

class _AppVersionRowState extends State<_AppVersionRow> {
  late final Future<String> _version = PlatformAppVersionRepository()
      .installedVersion()
      .catchError((_) => 'Unavailable');

  @override
  Widget build(BuildContext context) => FutureBuilder<String>(
    future: _version,
    builder: (_, snap) => AppSettingsRow(
      icon: Icons.info_outline_rounded,
      title: 'App version',
      subtitle: snap.data ?? 'Checking…',
    ),
  );
}
