import 'package:school_sync/school_sync.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/app_config.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/helpers/date_helper.dart' show salaryLines;
import '../../auth/bloc/auth_bloc.dart';
import '../../crew/models/crew_models.dart';
import '../../shared/widgets/crew_widgets.dart';
import '../../trips/screens/widgets/trip_card.dart';

/// Figma 4. Profile, in the parent app's style: identity card (bus, route, joined), licence, contact details,
/// work tools (attendance, leave, notices, trip history, call the helper), app version and sign out.
class ProfileScreen extends StatelessWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context) => DriverTabPage(
    header: const DriverTabHeader(title: 'Profile'),
    body: CrewContextView(
      requireBus: false,
      builder: (context, ctx) {
        final me = ctx.me;
        final bus = ctx.bus;
        final helper = ctx.partner;
        final expiry = me.licenseExpiry == null ? null : DateTime.tryParse(me.licenseExpiry!);
        final licenseSoon = expiry != null && expiry.difference(DateTime.now()).inDays < 30;
        final salary = me.terms.salary, inc = salary?.lastIncrement;
        final pay = salary == null ? null : salaryLines(salary.monthlyPaise, incrementPaise: inc?.amountPaise, effectiveFrom: inc?.effectiveFrom ?? '');
        final identity = <Widget>[
          AppCard(
            radius: R.xl,
            color: C.panel,
            border: C.panelBorder,
            padding: EdgeInsets.all(16.r),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Avatar(me.name, size: 64, image: me.photo),
                    SizedBox(width: 14.w),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(me.name, style: T.h1, maxLines: 1, overflow: TextOverflow.ellipsis),
                          Text('${me.role.label}${bus == null ? '' : ' · ${bus.label}'}', style: T.small),
                          SizedBox(height: 6.h),
                          Wrap(
                            spacing: 6.w,
                            runSpacing: 4.h,
                            children: [
                              if (me.empId.isNotEmpty) Pill('ID ${me.empId}', tone: Tone.neutral),
                              Pill(me.status, tone: me.status == 'Active' ? Tone.success : Tone.warning, dot: true),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                SizedBox(height: 14.h),
                Row(
                  children: [
                    Expanded(child: InfoCell('Bus', bus?.label ?? 'None', icon: Icons.directions_bus_rounded)),
                    SizedBox(width: 8.w),
                    Expanded(child: InfoCell('Route', bus?.routeName ?? '--', icon: Icons.route_rounded)),
                    SizedBox(width: 8.w),
                    Expanded(child: InfoCell('Joined', me.joined == null ? '--' : fmtMonthYear(me.joined!), icon: Icons.badge_rounded)),
                  ],
                ),
              ],
            ),
          ),
          if (me.licenseNo != null) ...[
            SizedBox(height: 12.h),
            AppCard(
              radius: R.xl,
              padding: EdgeInsets.all(14.r),
              child: Row(
                children: [
                  IconTile(Icons.badge_rounded, tone: licenseSoon ? Tone.danger : Tone.success, size: 44),
                  SizedBox(width: 12.w),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('DRIVING LICENCE', style: T.capsMuted),
                        Text(me.licenseNo!, style: T.bodyStrong),
                        Text(
                          expiry == null
                              ? 'Expiry not recorded'
                              : '${licenseSoon ? 'Renew soon · expires' : 'Valid till'} ${fmtTripDate(me.licenseExpiry!)} ${expiry.year}',
                          style: T.small.copyWith(color: licenseSoon ? C.danger : C.slate),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
          const SectionHeader('Contact', icon: Icons.contact_phone_outlined),
          AppSettingsGroup([
            AppSettingsRow(
              icon: Icons.phone_rounded,
              title: 'Phone',
              subtitle: me.phone.isEmpty ? 'Not set' : me.phone,
              trailing: Icon(Icons.edit_rounded, size: 18.r, color: C.primary),
              onTap: () => context.push(RoutePaths.editProfile),
            ),
            AppSettingsRow(icon: Icons.email_rounded, title: 'Login email', subtitle: me.email),
            AppSettingsRow(
              icon: Icons.home_rounded,
              title: 'Address',
              subtitle: me.address.isEmpty ? 'Not set' : me.address,
              onTap: () => context.push(RoutePaths.editProfile),
            ),
            if (me.bloodGroup.isNotEmpty)
              AppSettingsRow(icon: Icons.bloodtype_outlined, title: 'Blood group', subtitle: me.bloodGroup),
            AppSettingsRow(
              icon: Icons.emergency_rounded,
              title: 'Emergency contact',
              subtitle: me.emergencyName.isEmpty ? 'Not set' : '${me.emergencyName} · ${me.emergencyPhone}',
              onTap: () => context.push(RoutePaths.editProfile),
            ),
          ]),
          // the role's salary from the staff_self card (hidden when the school has not set one)
          if (pay != null) ...[
            const SectionHeader('Pay', icon: Icons.payments_outlined),
            AppSettingsGroup([AppSettingsRow(icon: Icons.currency_rupee_rounded, title: pay.$1, subtitle: pay.$2)]),
          ],
        ];
        final work = <Widget>[
          const SectionHeader('Work', icon: Icons.work_outline_rounded),
          AppSettingsGroup([
            AppSettingsRow(
              icon: Icons.fact_check_rounded,
              title: 'My attendance',
              subtitle: 'Check-in days and punctuality',
              onTap: () => context.push(RoutePaths.attendance),
            ),
            AppSettingsRow(icon: Icons.event_busy_rounded, title: 'Leave requests', subtitle: 'Apply and track leave', onTap: () => context.push(RoutePaths.leave)),
            AppSettingsRow(icon: Icons.campaign_rounded, title: 'Transport notices', subtitle: 'From the transport office', onTap: () => context.push(RoutePaths.notices)),
            AppSettingsRow(icon: Icons.history_rounded, title: 'Trip history', subtitle: 'Past trips of your bus', onTap: () => context.push(RoutePaths.tripHistory)),
            if (helper != null)
              AppSettingsRow(
                icon: Icons.call_rounded,
                title: 'Call ${helper.name}',
                subtitle: '${helper.role.label} on ${bus?.label ?? 'your bus'}',
                onTap: () => callNumber(context, helper.phone, name: helper.name),
              ),
          ]),
          const SectionHeader('App', icon: Icons.info_outline_rounded),
          const AppSettingsGroup([_AppVersionRow()]),
          SizedBox(height: 16.h),
          AppButton(
            'Sign out',
            icon: Icons.logout_rounded,
            kind: BtnKind.outline,
            onPressed: () async {
              final ok = await AppDialogs.showConfirmDialog(
                context,
                title: 'Sign out?',
                message: 'You will need your email and password to sign in again.',
                confirm: 'Sign out',
                danger: true,
              );
              if (ok && context.mounted) context.read<AuthBloc>().add(const LogoutRequested());
            },
          ),
          SizedBox(height: 12.h),
          Text(
            'Edvio Driver · ${AppConfig.isFirebase ? 'school server' : 'demo data'}${ctx.schoolName.isEmpty ? '' : ' · ${ctx.schoolName}'}',
            style: T.small,
            textAlign: TextAlign.center,
          ),
        ];
        return AppTabBody(side: work, children: identity);
      },
    ),
  );
}

/// The installed app version as a plain row (as in the parent app): no loading shimmer, "Checking…" until read.
class _AppVersionRow extends StatefulWidget {
  const _AppVersionRow();
  @override
  State<_AppVersionRow> createState() => _AppVersionRowState();
}

class _AppVersionRowState extends State<_AppVersionRow> {
  late final Future<String> _version = getIt<IAppVersionRepository>().installedVersion().catchError((_) => 'Unavailable');

  @override
  Widget build(BuildContext context) => FutureBuilder<String>(
    future: _version,
    builder: (_, snap) => AppSettingsRow(icon: Icons.info_outline_rounded, title: 'App version', subtitle: snap.data ?? 'Checking…'),
  );
}
