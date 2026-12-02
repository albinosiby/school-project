import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:go_router/go_router.dart';
import 'config/app_config.dart';
import 'config/routes/routes.dart';
import 'config/routes/routes_config.dart';
import 'constants/app_constants.dart';
import 'design_system/design_system.dart';
import 'di/injection.dart';
import 'firebase_options.dart';
import 'modules/auth/bloc/auth_bloc.dart';
import 'modules/crew/bloc/crew_bloc.dart';
import 'modules/notifications/bloc/notifications_bloc.dart';
import 'modules/profile/bloc/profile_bloc.dart';
import 'utils/services/firebase/push_notification_service.dart';

Future<void> main() async {
  final app = await bootstrap();
  runApp(app);
  if (AppConfig.isFirebase) _listenForPush(app.router);
}

/// Firebase (when BACKEND=firebase), DI and the restored session; returns the app. Tests call it too.
Future<StaffApp> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  usePathUrlStrategy();
  if (AppConfig.isFirebase && Firebase.apps.isEmpty) {
    final options = DefaultFirebaseOptions.currentPlatform;
    // test builds talk to the emulators' demo project, never the live one
    await Firebase.initializeApp(options: AppConfig.useEmulator ? options.copyWith(projectId: AppConfig.emulatorProject) : options);
    // offline cache: reads show cached data at once and refresh from the server (works offline too)
    FirebaseFirestore.instance.settings = const Settings(persistenceEnabled: true);
    if (AppConfig.useEmulator) {
      await FirebaseAuth.instance.useAuthEmulator(AppConfig.emulatorHost, 9099, automaticHostMapping: !AppConfig.emulatorUsb);
      FirebaseFirestore.instance.useFirestoreEmulator(AppConfig.emulatorHost, 8080, automaticHostMapping: !AppConfig.emulatorUsb);
    }
  }
  await configureDependencies();
  SystemChrome.setSystemUIOverlayStyle(const SystemUiOverlayStyle(
    statusBarColor: Colors.transparent,
    statusBarIconBrightness: Brightness.dark,
    systemNavigationBarColor: Color(0xFFF8FAFC),
    systemNavigationBarIconBrightness: Brightness.dark,
  ));
  final auth = getIt<AuthBloc>()..add(const AuthStarted());
  await auth.stream.firstWhere((s) => s.status != AuthStatus.unknown); // saved session restored
  return StaffApp(router: createRouter(auth));
}

/// Shows snack bars for pushes that arrive while the app is open, and opens the screen of a tapped notification
/// (`data.route`; unknown routes open the notifications list).
final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

void _listenForPush(GoRouter router) {
  final push = getIt<PushNotificationService>();
  push.openedRoutes.listen((r) => router.go(RoutePaths.pushTarget(r)));
  push.foregroundMessages.listen((m) {
    rootMessengerKey.currentState?.showSnackBar(SnackBar(
      behavior: SnackBarBehavior.floating,
      duration: const Duration(seconds: 6),
      content: Text(m.body.isEmpty ? m.title : '${m.title}\n${m.body}', maxLines: 3, overflow: TextOverflow.ellipsis),
      action: m.route == null ? null : SnackBarAction(label: 'Open', onPressed: () => router.go(RoutePaths.pushTarget(m.route))),
    ));
  });
}

/// Largest ScreenUtil scale: sizes never grow past the design on big screens (same cap as the parent app).
const double kMaxUiScale = 1.0;

class StaffApp extends StatefulWidget {
  const StaffApp({super.key, required this.router});
  final GoRouter router;

  @override
  State<StaffApp> createState() => _StaffAppState();
}

class _StaffAppState extends State<StaffApp> {
  @override
  void initState() {
    super.initState();
    final user = getIt<AuthBloc>().state.user;
    if (user != null) loadSessionData(user);
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      // ScreenUtil scales the 402x874 design to the screen. Smaller phones scale down; on bigger phones (or a small
      // "Display size" setting) the scale is capped at kMaxUiScale, so they show more content instead of larger buttons
      // and cards. Wider screens show the layout in a centred column (kContentMaxWidth) at the same cap.
      final mobile = box.maxWidth < Breakpoints.mobile;
      final Size design;
      if (mobile) {
        design = Size(
          math.max(AppConstants.designWidth, box.maxWidth / kMaxUiScale),
          math.max(AppConstants.designHeight, box.maxHeight / kMaxUiScale),
        );
      } else {
        // ScreenUtil measures the whole window: pick the design size that gives the column's scale
        final scale = math.min(kContentMaxWidth / AppConstants.designWidth, kMaxUiScale);
        design = Size(box.maxWidth / scale, box.maxHeight / scale);
      }
      return ScreenUtilInit(
        designSize: design,
        minTextAdapt: true,
        splitScreenMode: true,
        builder: (_, _) => MultiBlocProvider(
          providers: [
            BlocProvider<AuthBloc>.value(value: getIt<AuthBloc>()),
            BlocProvider<ProfileBloc>.value(value: getIt<ProfileBloc>()),
            BlocProvider<NotificationsBloc>.value(value: getIt<NotificationsBloc>()),
            BlocProvider<CrewBloc>.value(value: getIt<CrewBloc>()),
          ],
          child: BlocListener<AuthBloc, AuthState>(
            listenWhen: (a, b) => a.status != b.status,
            listener: (context, auth) {
              // load the member's data when signing in; forget it when signing out
              if (auth.isAuthenticated) {
                loadSessionData(auth.user!);
              } else if (auth.status == AuthStatus.unauthenticated) {
                clearSessionData();
              }
            },
            child: MaterialApp.router(
              title: AppConstants.appName,
              debugShowCheckedModeBanner: false,
              theme: AppTheme.light,
              darkTheme: AppTheme.dark,
              themeMode: ThemeMode.light, // designs are light-only
              routerConfig: widget.router,
              scaffoldMessengerKey: rootMessengerKey,
            ),
          ),
        ),
      );
    },
  );
}
