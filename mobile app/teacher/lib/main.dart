import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_web_plugins/url_strategy.dart';
import 'config/app_config.dart';
import 'firebase_options.dart';
import 'modules/auth/bloc/auth_bloc.dart';
import 'modules/auth/bloc/auth_events.dart';
import 'modules/auth/bloc/auth_states.dart';
import 'config/routes/routes_config.dart';
import 'constants/app_constants.dart';
import 'design_system/design_system.dart';
import 'di/global_blocs.dart';
import 'di/injection.dart';
import 'utils/services/app_messenger.dart';
import 'utils/services/firebase/push_notification_service.dart';

Future<void> main() async {
  runApp(await bootstrap());
  if (AppConfig.isFirebase) _listenForPush();
}

/// Firebase (when BACKEND=firebase), DI and the restored session; returns the app. Integration tests call it too.
Future<TeacherApp> bootstrap() async {
  WidgetsFlutterBinding.ensureInitialized();
  usePathUrlStrategy();
  if (AppConfig.isFirebase && Firebase.apps.isEmpty) {
    final options = DefaultFirebaseOptions.currentPlatform;
    // test builds talk to the emulators' demo project, never the live one
    await Firebase.initializeApp(options: AppConfig.useEmulator ? options.copyWith(projectId: AppConfig.emulatorProject) : options);
    // offline cache (default on mobile, opt-in on web) so cached data shows instantly and works offline
    FirebaseFirestore.instance.settings = const Settings(persistenceEnabled: true);
    if (AppConfig.useEmulator) {
      final map = !AppConfig.emulatorUsb;
      await FirebaseAuth.instance.useAuthEmulator(AppConfig.emulatorHost, 9099, automaticHostMapping: map);
      FirebaseFirestore.instance.useFirestoreEmulator(AppConfig.emulatorHost, 8080, automaticHostMapping: map);
      FirebaseFunctions.instanceFor(region: 'asia-south1').useFunctionsEmulator(AppConfig.emulatorHost, 5001, automaticHostMapping: map);
      await FirebaseStorage.instance.useStorageEmulator(AppConfig.emulatorHost, 9199, automaticHostMapping: map);
    }
  }
  await configureDependencies();
  // Restore the saved session before the first frame so the router guard starts on the right screen.
  final auth = getIt<AuthBloc>()..add(const AuthStarted());
  await auth.stream.firstWhere((s) => s.status != AuthStatus.unknown);
  return const TeacherApp();
}

/// Shows snack bars for messages that arrive while the app is open, and opens the screen of a tapped notification.
void _listenForPush() {
  final push = getIt<PushNotificationService>();
  push.openedRoutes.listen(router.go);
  push.foregroundMessages.listen((m) {
    rootMessengerKey.currentState?.showSnackBar(SnackBar(
      behavior: SnackBarBehavior.floating,
      // snack bars with an action persist by default; a push banner should go away on its own
      duration: const Duration(seconds: 6),
      persist: false,
      content: Text(m.body.isEmpty ? m.title : '${m.title}\n${m.body}', maxLines: 3, overflow: TextOverflow.ellipsis),
      action: m.route == null ? null : SnackBarAction(label: 'Open', onPressed: () => router.go(m.route!)),
    ));
  });
}

/// Largest ScreenUtil scale: sizes never grow past the design on big screens.
const double kMaxUiScale = 1.0;

class TeacherApp extends StatelessWidget {
  const TeacherApp({super.key});

  @override
  Widget build(BuildContext context) => LayoutBuilder(
        builder: (context, box) {
          // ScreenUtil scales the 390x844 Figma frame to the screen. Smaller phones scale down; on bigger phones (or a
          // small "Display size" setting) the scale is capped at 1, so they show more content instead of larger
          // buttons and cards. A phone held sideways keeps 1:1 sizes. Tablets and desktops scale like the phone
          // column (kContentMaxWidth), with the same cap.
          final mobile = box.maxWidth < Breakpoints.mobile;
          final Size design;
          if (mobile) {
            design = Size(
              math.max(AppConstants.designWidth, box.maxWidth / kMaxUiScale),
              math.max(AppConstants.designHeight, box.maxHeight / kMaxUiScale),
            );
          } else if (isPhoneLandscape(box.biggest)) {
            design = box.biggest;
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
              child: MaterialApp.router(
                title: AppConstants.appName,
                debugShowCheckedModeBanner: false,
                theme: AppTheme.light,
                darkTheme: AppTheme.dark,
                themeMode: ThemeMode.light, // designs are light-only
                routerConfig: router,
                scaffoldMessengerKey: rootMessengerKey,
              ),
            ),
          );
        },
      );
}
