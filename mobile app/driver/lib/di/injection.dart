import 'package:school_sync/school_sync.dart';
import 'package:get_it/get_it.dart';
import '../config/app_config.dart';
import '../modules/attendance/bloc/attendance_bloc.dart';
import '../modules/attendance/repositories/attendance_repository_interface.dart';
import '../modules/auth/bloc/auth_bloc.dart';
import '../modules/auth/repositories/auth_repository_interface.dart';
import '../modules/crew/bloc/crew_bloc.dart';
import '../modules/crew/bloc/profile_bloc.dart';
import '../modules/crew/repositories/crew_repository_interface.dart';
import '../modules/crew_attendance/bloc/crew_attendance_bloc.dart';
import '../modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import '../modules/institutions/bloc/institution_bloc.dart';
import '../modules/institutions/repositories/institution_repository_interface.dart';
import '../modules/institutions/repositories/local_institution_repository.dart';
import '../modules/leave/bloc/leave_bloc.dart';
import '../modules/leave/repositories/leave_repository_interface.dart';
import '../modules/live_location/bloc/live_share_bloc.dart';
import '../modules/live_location/repositories/live_location_repository_interface.dart';
import '../modules/notices/bloc/notices_bloc.dart';
import '../modules/notices/repositories/notice_repository_interface.dart';
import '../modules/students/bloc/roster_bloc.dart';
import '../modules/students/repositories/student_repository_interface.dart';
import '../modules/trips/bloc/trips_bloc.dart';
import '../modules/trips/models/trip_models.dart';
import '../modules/trips/repositories/trip_repository_interface.dart';
import '../utils/services/cache_service.dart';
import '../utils/services/firebase/push_notification_service.dart';
import '../utils/services/link_launcher.dart';
import '../utils/services/local_storage_service.dart';
import '../utils/services/location_service.dart';
import 'demo_data.dart';
import 'firebase_repositories.dart';
import 'mock_repositories.dart';

final GetIt getIt = GetIt.instance;

/// Registers services, repositories (interface -> implementation) and BLoCs.
/// Backends: local demo (default) and Firestore (`--dart-define=BACKEND=firebase`, see [registerFirebaseRepositories]).
/// [linkLauncher] lets tests replace `url_launcher`; [store] lets tests seed the demo school.
Future<void> configureDependencies({LinkLauncher? linkLauncher, DemoStore? store}) async {
  await getIt.reset();

  final storage = LocalStorageService();
  await storage.init();
  getIt.registerSingleton<LocalStorageService>(storage);
  getIt.registerSingleton<CacheService>(CacheService());
  getIt.registerSingleton<LinkLauncher>(linkLauncher ?? UrlLauncherLinkLauncher());
  getIt.registerLazySingleton<IAppVersionRepository>(() => PlatformAppVersionRepository());

  // the phone's GPS for the live bus location (contract 14.10); the demo has a fixed position and no permission prompt
  getIt.registerLazySingleton<ILocationService>(() => AppConfig.isFirebase ? GeolocatorLocationService() : DemoLocationService());

  if (AppConfig.isFirebase) {
    registerFirebaseRepositories(getIt);
  } else {
    final demo = store ?? DemoStore();
    final session = MockSession(demo);
    getIt.registerSingleton<DemoStore>(demo);
    getIt.registerSingleton<MockSession>(session);
    // push notifications are a Firebase-build feature: the demo has none
    getIt.registerSingleton<IPushNotificationService>(NoopPushNotificationService());
    // the school directory of sign-in: the demo school (with the demo crew) and a few others
    getIt.registerLazySingleton<IInstitutionRepository>(() => LocalInstitutionRepository(getIt()));
    getIt.registerLazySingleton<IAuthRepository>(() => MockAuthRepository(session, getIt()));
    getIt.registerLazySingleton<ICrewRepository>(() => MockCrewRepository(session, getIt()));
    getIt.registerLazySingleton<IStudentRepository>(() => MockStudentRepository(session, getIt()));
    getIt.registerLazySingleton<ITripRepository>(() => MockTripRepository(session, getIt()));
    getIt.registerLazySingleton<IAttendanceRepository>(() => MockAttendanceRepository(session, getIt()));
    getIt.registerLazySingleton<ICrewAttendanceRepository>(() => MockCrewAttendanceRepository(session, getIt()));
    getIt.registerLazySingleton<ILeaveRepository>(() => MockLeaveRepository(session, getIt()));
    getIt.registerLazySingleton<INoticeRepository>(() => MockNoticeRepository(session, getIt()));
    getIt.registerLazySingleton<ILiveLocationRepository>(() => MockLiveLocationRepository(session));
  }

  // BLoCs: global singletons (auth, crew context) and factories for screen-scoped ones
  getIt.registerLazySingleton<AuthBloc>(() => AuthBloc(getIt()));
  // sign-in's school field (one per sign-in screen; the chosen school itself is remembered on the device)
  getIt.registerFactory<InstitutionBloc>(() => InstitutionBloc(getIt()));
  getIt.registerLazySingleton<CrewBloc>(() => CrewBloc(getIt()));
  // app-wide: sharing goes on when the crew leave the trip screen
  getIt.registerLazySingleton<LiveShareBloc>(() => LiveShareBloc(getIt(), getIt(), getIt()));
  getIt.registerFactory<RosterBloc>(() => RosterBloc(getIt()));
  getIt.registerFactory<DayTripsBloc>(() => DayTripsBloc(getIt()));
  getIt.registerFactory<TripHistoryBloc>(() => TripHistoryBloc(getIt()));
  getIt.registerFactory<TripActionBloc>(() => TripActionBloc(getIt()));
  getIt.registerFactoryParam<AttendanceBloc, Trip, void>((trip, _) => AttendanceBloc(getIt(), trip));
  getIt.registerFactory<BusAttendanceHistoryBloc>(() => BusAttendanceHistoryBloc(getIt()));
  getIt.registerFactory<CrewAttendanceBloc>(() => CrewAttendanceBloc(getIt()));
  getIt.registerFactory<PunchBloc>(() => PunchBloc(getIt()));
  getIt.registerFactory<LeavesBloc>(() => LeavesBloc(getIt()));
  getIt.registerFactory<LeaveFormBloc>(() => LeaveFormBloc(getIt()));
  getIt.registerFactory<NoticesBloc>(() => NoticesBloc(getIt()));
  getIt.registerFactory<ProfileFormBloc>(() => ProfileFormBloc(getIt()));
}

/// Forget cached data of the previous driver (sign-out).
void clearSessionData() {
  getIt<CacheService>().clear();
  if (getIt.isRegistered<LiveShareBloc>()) getIt<LiveShareBloc>().add(const LiveShareStop());
  if (getIt.isRegistered<CrewBloc>()) {
    getIt.unregister<CrewBloc>();
    getIt.registerLazySingleton<CrewBloc>(() => CrewBloc(getIt()));
  }
}
