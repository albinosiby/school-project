import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../../di/injection.dart';
import '../../../utils/services/link_launcher.dart';
import '../../attendance/models/attendance_models.dart';
import '../../students/models/student_models.dart';
import '../../crew/bloc/crew_bloc.dart';
import '../../trips/models/trip_models.dart';

/// Icon tile and caption of the tabs when the caller does not pass its own.
const _tabDefaults = <String, (IconData, String)>{
  'Trips': (Icons.route_rounded, "Today's runs, stops and history"),
  'Students': (Icons.groups_rounded, 'Roster, stops and guardians'),
  'Profile': (Icons.person_rounded, 'Account, attendance and leave'),
};

/// Top bar of the four tab screens, like the parent app's ParentTabHeader: the app logo (Home) or the tab's icon
/// tile, an optional eyebrow, the title and a caption, and on Home the bell (transport notices). One clean white
/// bar with a hairline.
class DriverTabHeader extends StatelessWidget {
  const DriverTabHeader({super.key, required this.title, this.subtitle, this.eyebrow, this.icon, this.bell = false, this.semanticLabel});
  final String title;
  final String? subtitle, eyebrow;

  /// Icon of the tile; null uses the tab's default icon, or the app logo when the tab has none (Home).
  final IconData? icon;

  /// Home shows the bell (-> transport notices); the other tabs do not.
  final bool bell;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final defaults = _tabDefaults[title];
    final name = context.select<CrewBloc, String>((b) => b.state.data?.me.name ?? '');
    return AppTabHeader(
      title: title,
      eyebrow: eyebrow,
      subtitle: subtitle ?? defaults?.$2,
      icon: icon ?? defaults?.$1,
      userName: name,
      showBell: bell,
      showAvatar: false,
      semanticLabel: semanticLabel,
      onBell: () => context.push(RoutePaths.notices),
      onAvatar: () => context.go(RoutePaths.profile),
    );
  }
}

/// The tab screens' frame: grey page, [DriverTabHeader] on top and [body] below it.
class DriverTabPage extends StatelessWidget {
  const DriverTabPage({super.key, required this.header, required this.body});
  final Widget header, body;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: C.surface,
    child: Column(children: [header, Expanded(child: body)]),
  );
}

/// The signed-in crew context, or a loading / error / "no bus" placeholder.
class CrewContextView extends StatelessWidget {
  const CrewContextView({super.key, required this.builder, this.requireBus = true});
  final Widget Function(BuildContext context, CrewContext ctx) builder;
  final bool requireBus;

  @override
  Widget build(BuildContext context) => BlocBuilder<CrewBloc, DataState<CrewContext>>(
    builder: (context, state) {
      if (state.hasError) {
        return AppErrorWidget(message: state.error ?? 'Could not load your profile.', onRetry: () => context.read<CrewBloc>().add(const LoadData()));
      }
      final ctx = state.data;
      if (ctx == null) return const AppLoading();
      if (requireBus && ctx.bus == null) {
        return Center(
          child: AppEmptyState('No bus allotted yet', hint: 'The transport office has not put you on a bus. Check back later or call the office.', icon: Icons.no_transfer_rounded),
        );
      }
      return builder(context, ctx);
    },
  );
}

/// Opens the phone dialer for [phone]; falls back to a snack bar with the number.
Future<void> callNumber(BuildContext context, String phone, {String? name}) async {
  final digits = phone.replaceAll(RegExp(r'[^\d+]'), '');
  final ok = digits.length >= 6 && await getIt<LinkLauncher>().open('tel:$digits');
  if (!ok && context.mounted) {
    ScaffoldMessenger.of(context)..hideCurrentSnackBar()..showSnackBar(SnackBar(
      behavior: SnackBarBehavior.floating,
      content: Text(digits.isEmpty ? 'No phone number on record${name == null ? '' : ' for $name'}.' : 'Call ${name ?? ''} at $phone'),
    ));
  }
}

/// Phone button of the student and helper rows. At least 44 px so it is easy to hit in a moving bus; with
/// [label] it shows the word next to the icon ("Call").
class CallButton extends StatelessWidget {
  const CallButton({super.key, required this.phone, this.name, this.size = 44, this.label});
  final String phone;
  final String? name, label;
  final double size;

  @override
  Widget build(BuildContext context) => Semantics(
    container: true,
    button: true,
    label: 'Call ${name ?? 'parent'}',
    onTap: () => callNumber(context, phone, name: name),
    excludeSemantics: true,
    child: Material(
      color: C.primarySoft,
      borderRadius: BorderRadius.circular(R.md),
      child: InkWell(
        borderRadius: BorderRadius.circular(R.md),
        onTap: () => callNumber(context, phone, name: name),
        child: Container(
          height: size.r,
          constraints: BoxConstraints(minWidth: size.r),
          padding: label == null ? null : EdgeInsets.symmetric(horizontal: 14.w),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(Icons.call_rounded, size: 20.r, color: C.primary),
              if (label != null) ...[SizedBox(width: 6.w), Text(label!, style: T.bodyStrong.copyWith(color: C.primary))],
            ],
          ),
        ),
      ),
    ),
  );
}

Tone tripTone(TripStatus s) => switch (s) {
  TripStatus.scheduled => Tone.neutral,
  TripStatus.active => Tone.success,
  TripStatus.completed => Tone.brand,
};

Tone markTone(MarkStatus? s) => switch (s) {
  MarkStatus.boarded => Tone.success,
  MarkStatus.dropped => Tone.brand,
  MarkStatus.absent => Tone.danger,
  null => Tone.neutral,
};

Tone leaveTone(String status) => switch (status) {
  'Approved' => Tone.success,
  'Rejected' => Tone.danger,
  _ => Tone.warning,
};

String clock(DateTime? d) => d == null ? '--:--' : '${d.hour % 12 == 0 ? 12 : d.hour % 12}:${d.minute.toString().padLeft(2, '0')} ${d.hour < 12 ? 'AM' : 'PM'}';

/// "06:45" -> "6:45 AM".
String clock24(String? t) {
  if (t == null || t.isEmpty) return '--:--';
  final p = t.split(':');
  final h = int.tryParse(p.first) ?? 0, m = p.length > 1 ? p[1] : '00';
  return '${h % 12 == 0 ? 12 : h % 12}:$m ${h < 12 ? 'AM' : 'PM'}';
}

/// Labelled value box of the cards' stat rows (the parent home's boxes): caps label, value below.
class InfoCell extends StatelessWidget {
  const InfoCell(this.label, this.value, {super.key, this.icon});
  final String label, value;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.symmetric(horizontal: 10.w, vertical: 9.h),
    decoration: BoxDecoration(color: C.surface, borderRadius: BorderRadius.circular(R.md), border: Border.all(color: C.border)),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(children: [
          if (icon != null) ...[Icon(icon, size: 14.r, color: C.slate), SizedBox(width: 4.w)],
          // scale the caption down instead of clipping it at large system text sizes
          Expanded(child: Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, child: Text(label, style: T.capsMuted.copyWith(fontSize: 10.sp), maxLines: 1)))),
        ]),
        SizedBox(height: 4.h),
        Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, child: Text(value, style: T.h3, maxLines: 1))),
      ],
    ),
  );
}

/// Guardian name and relation on one line, the phone number on its own line (it must stay readable at large text sizes).
class GuardianLine extends StatelessWidget {
  const GuardianLine({super.key, required this.student});
  final BusStudent student;
  @override
  Widget build(BuildContext context) {
    final s = student;
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Icon(Icons.person_outline_rounded, size: 14.r, color: C.slate),
        SizedBox(width: 4.w),
        Expanded(child: Text(s.guardian.isEmpty ? 'Guardian not recorded' : '${s.guardian}${s.relation.isEmpty ? '' : ' (${s.relation})'}', style: T.small, maxLines: 1, overflow: TextOverflow.ellipsis)),
      ]),
      if (s.phone.isNotEmpty) Padding(padding: EdgeInsets.only(left: 18.w), child: Text(s.phone, style: T.smallStrong, maxLines: 1, overflow: TextOverflow.ellipsis)),
    ]);
  }
}
