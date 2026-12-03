import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:go_router/go_router.dart';
import 'package:google_fonts/google_fonts.dart';
import 'config/app_config.dart';
import 'config/routes/routes.dart';
import 'config/routes/routes_config.dart';
import 'constants/app_constants.dart';
import 'design_system/design_system.dart';
import 'di/injection.dart';
import 'firebase_options.dart';
import 'modules/auth/bloc/auth_bloc.dart';
import 'modules/crew/bloc/crew_bloc.dart';
import 'modules/live_location/bloc/live_share_bloc.dart';
import 'utils/services/firebase/push_notification_service.dart';

Future<void> main() async {
  final app = await bootstrap();
  runApp(app);
  if (AppConfig.isFirebase) _listenForPush(app.router);
}

/// Firebase (when BACKEND=firebase), DI and the restored session; returns the app. Integration tests call it too.
Future<DriverApp> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Inter ships in assets/fonts; never fetch fonts over the network (buses have no data on the road)
  GoogleFonts.config.allowRuntimeFetching = false;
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
    systemNavigationBarColor: Color(0xFFF7F9FB),
    systemNavigationBarIconBrightness: Brightness.dark,
  ));
  final auth = getIt<AuthBloc>()..add(const AuthStarted());
  await auth.stream.firstWhere((s) => s.status != AuthStatus.unknown); // saved session restored
  return DriverApp(router: createRouter(auth));
}

final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

/// Opens the screen of a tapped notification (`data.route`, checked by [RoutePaths.pushTarget]: anything unknown opens
/// Home) and shows a snack bar for a push that arrives while the app is open when it could not be posted as a notification.
void _listenForPush(GoRouter router) {
  final push = getIt<IPushNotificationService>();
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

class DriverApp extends StatefulWidget {
  const DriverApp({super.key, required this.router});
  final GoRouter router;

  @override
  State<DriverApp> createState() => _DriverAppState();
}

class _DriverAppState extends State<DriverApp> {
  // the app is closing: stop sharing the bus location (best effort; readers also treat a fix older than 2 min as stale)
  late final _lifecycle = AppLifecycleListener(onDetach: () => getIt<LiveShareBloc>().add(const LiveShareStop()));

  @override
  void initState() {
    super.initState();
    _lifecycle;
    if (getIt<AuthBloc>().state.isAuthenticated) getIt<CrewBloc>().add(const LoadData());
  }

  @override
  void dispose() {
    _lifecycle.dispose();
    super.dispose();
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
            BlocProvider<CrewBloc>(create: (_) => getIt<CrewBloc>()),
          ],
          child: BlocListener<AuthBloc, AuthState>(
            listenWhen: (a, b) => a.status != b.status,
            listener: (context, auth) {
              // load the crew context when signing in; forget it when signing out
              if (auth.isAuthenticated) {
                context.read<CrewBloc>().add(const LoadData());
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
