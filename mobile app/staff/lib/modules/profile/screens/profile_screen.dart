import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../auth/bloc/auth_bloc.dart';
import '../../gate_pass/repositories/gate_pass_repository_interface.dart';
import '../../shared/widgets/crew_widgets.dart' show CallButton;
import '../../shell/screens/widgets/staff_tab_header.dart';
import '../../../utils/helpers/clock.dart';
import '../bloc/profile_bloc.dart';

/// Profile tab: identity, designation, employee id, phone and email (office staff: the `staff` directory record;
/// bus helpers: their `tr_crew` record), shortcuts, and sign out.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: C.surface,
    child: Column(children: [
      const StaffTabHeader(title: 'Profile', icon: Icons.person_rounded, avatar: false),
      Expanded(
        child: BlocBuilder<ProfileBloc, DataState<StaffProfile>>(
          builder: (context, s) {
            final user = context.select<AuthBloc, StaffUser?>((b) => b.state.user);
            if (s.hasError && s.data == null) {
              return AppErrorWidget(message: s.error ?? 'Could not load your profile.', onRetry: () => context.read<ProfileBloc>().add(const LoadData()));
            }
            final p = s.data;
            if (p == null || user == null) return const AppLoading();
            return _Body(p: p, user: user);
          },
        ),
      ),
    ]),
  );
}

class _Body extends StatelessWidget {
  const _Body({required this.p, required this.user});
  final StaffProfile p;
  final StaffUser user;

  @override
  Widget build(BuildContext context) {
    final identity = <Widget>[
      AppSurfaceCard(
        hero: true,
        color: C.panel,
        borderColor: C.panelBorder,
        child: Row(children: [
          Avatar(p.name, size: 64, image: p.photo),
          SizedBox(width: 14.w),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(p.name, style: T.h1, maxLines: 2, overflow: TextOverflow.ellipsis),
              SizedBox(height: 2.h),
              Text(p.designation, style: T.bodyStrong.copyWith(color: C.primary)),
              if (p.schoolName.isNotEmpty) Text(p.schoolName, style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis),
            ]),
          ),
        ]),
      ),
      SizedBox(height: 14.h),
      AppSurfaceCard(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 4.h),
        child: Column(children: [
          AppInfoTile(icon: Icons.badge_outlined, label: 'Employee ID', value: p.empId.isEmpty ? 'Not set' : p.empId),
          AppInfoTile(icon: Icons.work_outline_rounded, label: 'Designation', value: p.designation),
          if (p.department.isNotEmpty) AppInfoTile(icon: Icons.apartment_rounded, label: 'Department', value: p.department),
          if (p.bus.isNotEmpty) AppInfoTile(icon: Icons.directions_bus_outlined, label: 'Bus', value: p.bus),
          Row(children: [
            Expanded(child: AppInfoTile(icon: Icons.phone_outlined, label: 'Phone', value: p.phone.isEmpty ? 'Not set' : p.phone)),
            if (p.phone.isNotEmpty) CallButton(phone: p.phone, name: 'yourself', size: 36),
          ]),
          AppInfoTile(icon: Icons.mail_outline_rounded, label: 'Email', value: p.email.isEmpty ? user.email : p.email),
          if (p.joined.isNotEmpty) AppInfoTile(icon: Icons.event_outlined, label: 'Joined', value: fmtIsoDay(p.joined)),
          if (p.bloodGroup.isNotEmpty) AppInfoTile(icon: Icons.bloodtype_outlined, label: 'Blood group', value: p.bloodGroup),
          if (p.address.isNotEmpty) AppInfoTile(icon: Icons.home_outlined, label: 'Address', value: p.address),
          if (p.emergency.isNotEmpty) AppInfoTile(icon: Icons.emergency_outlined, label: 'Emergency contact', value: p.emergency),
          if (p.salary case final salary?) ...[
            AppInfoTile(key: const Key('salary'), icon: Icons.payments_outlined, label: 'Monthly salary', value: salary.monthly),
            if (salary.lastIncrement case final inc?) AppInfoTile(icon: Icons.trending_up_rounded, label: 'Last increment', value: inc),
          ],
        ]),
      ),
      SizedBox(height: 8.h),
      Text('To change these details, contact the school office.', style: T.small),
      SizedBox(height: 16.h),
    ];
    final links = <Widget>[
      StreamBuilder<bool>(
        stream: user.isHelper ? Stream.value(false) : getIt<IGatePassRepository>().watchEnabled(),
        builder: (_, gpSnap) => AppSettingsGroup([
          if (user.isHelper) ...[
            AppSettingsRow(icon: Icons.fact_check_outlined, title: 'My attendance', subtitle: 'Check in, check out, month view', onTap: () => context.go(RoutePaths.attendance)),
            AppSettingsRow(icon: Icons.event_note_outlined, title: 'Leave requests', subtitle: 'Apply or withdraw', onTap: () => context.go(RoutePaths.leave)),
          ] else if (gpSnap.data == true) ...[
            AppSettingsRow(icon: Icons.exit_to_app_rounded, title: 'Gate pass', subtitle: 'Request permission to leave campus', onTap: () => context.push(RoutePaths.gatePass)),
          ],
          AppSettingsRow(icon: Icons.handyman_outlined, title: 'My tasks', subtitle: 'Work assigned by the office', onTap: () => context.push(RoutePaths.tasks)),
          AppSettingsRow(icon: Icons.campaign_outlined, title: 'Notices', subtitle: 'From the school office', onTap: () => context.push(RoutePaths.notices)),
          AppSettingsRow(icon: Icons.notifications_none_rounded, title: 'Notifications', onTap: () => context.push(RoutePaths.notifications)),
        ]),
      ),
      SizedBox(height: 16.h),
      AppButton(
        'Sign out',
        key: const Key('sign_out'),
        icon: Icons.logout_rounded,
        kind: BtnKind.outline,
        onPressed: () async {
          final ok = await AppDialogs.showConfirmDialog(context, title: 'Sign out?', message: 'You stop getting notifications on this phone until you sign in again.', confirm: 'Sign out', danger: true);
          if (ok && context.mounted) context.read<AuthBloc>().add(const LogoutRequested());
        },
      ),
    ];
    return AppTabBody(
      onRefresh: () async {
        context.read<ProfileBloc>().add(const RefreshData());
        await Future<void>.delayed(const Duration(milliseconds: 400));
      },
      side: links,
      children: identity,
    );
  }
}
