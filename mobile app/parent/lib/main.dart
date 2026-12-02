import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'package:go_router/go_router.dart';
import 'config/app_config.dart';
import 'config/routes/routes.dart';
import 'config/routes/routes_config.dart';
import 'constants/app_constants.dart';
import 'design_system/design_system.dart';
import 'di/global_blocs.dart';
import 'di/injection.dart';
import 'firebase_options.dart';
import 'modules/auth/bloc/auth_bloc.dart';
import 'modules/family/bloc/family_bloc.dart';
import 'modules/notifications/models/notification_targets.dart';
import 'utils/services/firebase/push_service.dart';

Future<void> main() async {
  final app = await bootstrap();
  runApp(app);
  if (AppConfig.isFirebase) _listenForPush(app.router);
}

/// Firebase (when BACKEND=firebase), DI and the restored session; returns the app. Integration tests call it too.
Future<ParentApp> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  usePathUrlStrategy();
  if (AppConfig.isFirebase && Firebase.apps.isEmpty) {
    final options = DefaultFirebaseOptions.currentPlatform;
    // test builds talk to the emulators' demo project, never the live one
    await Firebase.initializeApp(
      options: AppConfig.useEmulator ? options.copyWith(projectId: AppConfig.emulatorProject) : options,
    );
    // offline cache: reads show cached data at once and refresh from the server (works offline too)
    FirebaseFirestore.instance.settings = const Settings(persistenceEnabled: true);
    // test builds only (--dart-define=EMULATOR=true): local Firebase emulators, reached through `adb reverse` on a phone
    if (AppConfig.useEmulator) {
      await FirebaseAuth.instance.useAuthEmulator(AppConfig.emulatorHost, 9099, automaticHostMapping: !AppConfig.emulatorUsb);
      FirebaseFirestore.instance.useFirestoreEmulator(AppConfig.emulatorHost, 8080, automaticHostMapping: !AppConfig.emulatorUsb);
    }
  }
  await configureDependencies();
  final auth = getIt<AuthBloc>()..add(const AuthStarted());
  await auth.stream.firstWhere(
    (s) => s.status != AuthStatus.unknown,
  ); // saved session restored
  return ParentApp(router: createRouter(auth));
}

/// Shows snack bars for messages that arrive while the app is open, and opens the screen of a tapped notification.
final rootMessengerKey = GlobalKey<ScaffoldMessengerState>();

void _listenForPush(GoRouter router) {
  final push = getIt<ParentPushService>();
  // the push's route as a parent app screen (teacher-style paths translated), else the notification centre
  push.openedRoutes.listen((r) => router.go(mapNotificationRoute(r) ?? RoutePaths.notifications));
  push.foregroundMessages.listen((m) {
    rootMessengerKey.currentState?.showSnackBar(SnackBar(
      behavior: SnackBarBehavior.floating,
      duration: const Duration(seconds: 6),
      content: Text(m.body.isEmpty ? m.title : '${m.title}\n${m.body}', maxLines: 3, overflow: TextOverflow.ellipsis),
      action: m.route == null ? null : SnackBarAction(label: 'Open', onPressed: () => router.go(m.route!)),
    ));
  });
}

/// Largest ScreenUtil scale: sizes never grow past the design on big screens.
const double kMaxUiScale = 1.0;

class ParentApp extends StatefulWidget {
  const ParentApp({super.key, required this.router});
  final GoRouter router;

  @override
  State<ParentApp> createState() => _ParentAppState();
}

class _ParentAppState extends State<ParentApp> {
  @override
  void initState() {
    super.initState();
    if (getIt<AuthBloc>().state.isAuthenticated)
      getIt<FamilyBloc>().add(const LoadFamily());
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      // ScreenUtil scales the 402x874 design to the screen. Smaller phones scale down; on bigger phones (or a small
      // "Display size" setting) the scale is capped at 1, so they show more content instead of larger buttons and
      // cards. Wider screens show the phone layout in a centred column (kContentMaxWidth) at the same cap.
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
          providers: globalBlocProviders(),
          child: BlocListener<AuthBloc, AuthState>(
            listenWhen: (a, b) => a.status != b.status,
            listener: (context, auth) {
              // Load the family when signing in; the sign-out button clears it.
              if (auth.isAuthenticated)
                context.read<FamilyBloc>().add(const LoadFamily());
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
