import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../design_system/design_system.dart';
import '../../auth/bloc/auth_bloc.dart';

/// Shell branch order in routes_config.dart.
const _home = 0, _attendance = 1, _leave = 2, _bus = 3, _students = 4, _profile = 5;

/// The dock tabs of a role, as shell branch indexes.
List<int> tabBranches(StaffRole role) => role == StaffRole.helper ? const [_home, _bus, _students, _profile] : const [_home, _attendance, _leave, _profile];

const _items = <int, AppNavItem>{
  _home: AppNavItem(Icons.home_outlined, Icons.home_rounded, 'Home'),
  _attendance: AppNavItem(Icons.fact_check_outlined, Icons.fact_check_rounded, 'Attendance'),
  _leave: AppNavItem(Icons.event_note_outlined, Icons.event_note_rounded, 'Leave'),
  _bus: AppNavItem(Icons.directions_bus_outlined, Icons.directions_bus_rounded, 'Bus'),
  _students: AppNavItem(Icons.groups_outlined, Icons.groups_rounded, 'Students'),
  _profile: AppNavItem(Icons.person_outline_rounded, Icons.person_rounded, 'Profile'),
};

/// Floating dock (phones) or navigation rail (tablets, landscape) with the signed-in role's four tabs. A branch that is
/// not one of the role's tabs (a helper opening /attendance or /leave from a notification) shows full screen.
class StaffShell extends StatelessWidget {
  const StaffShell({super.key, required this.navigationShell});
  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context) {
    final role = context.select<AuthBloc, StaffRole>((b) => b.state.user?.role ?? StaffRole.office);
    final tabs = tabBranches(role);
    final selected = tabs.indexOf(navigationShell.currentIndex);
    if (selected < 0) return AppNavScope(dock: false, child: navigationShell);
    void select(int i) => navigationShell.goBranch(tabs[i], initialLocation: tabs[i] == navigationShell.currentIndex);
    final items = [for (final t in tabs) _items[t]!];
    return ResponsiveBuilder(
      builder: (context, screen) {
        if (screen == ScreenType.mobile) {
          return AppNavScope(
            dock: true,
            child: Scaffold(
              extendBody: true,
              body: SafeArea(bottom: false, child: navigationShell),
              bottomNavigationBar: AppDock(items: items, index: selected, onTap: select),
            ),
          );
        }
        return AppNavScope(
          dock: false,
          child: Scaffold(
            body: Row(children: [
              SafeArea(
                right: false,
                child: NavigationRail(
                  selectedIndex: selected,
                  onDestinationSelected: select,
                  labelType: NavigationRailLabelType.all,
                  indicatorColor: C.primarySoft,
                  destinations: [
                    for (final d in items)
                      NavigationRailDestination(
                        icon: Icon(d.icon, size: 22.r),
                        selectedIcon: Icon(d.selectedIcon, color: C.primary, size: 22.r),
                        label: Text(d.label, style: T.small),
                      ),
                  ],
                ),
              ),
              const VerticalDivider(thickness: 1, width: 1),
              Expanded(
                child: ColoredBox(
                  color: C.surface,
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: kWideContentMaxWidth),
                      child: ColoredBox(color: C.bg, child: SafeArea(left: false, child: navigationShell)),
                    ),
                  ),
                ),
              ),
            ]),
          ),
        );
      },
    );
  }
}
