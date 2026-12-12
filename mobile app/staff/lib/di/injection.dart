import 'package:get_it/get_it.dart';
import '../config/app_config.dart';
import '../modules/auth/bloc/auth_bloc.dart';
import '../modules/auth/repositories/auth_repository_interface.dart';
import '../modules/bus_attendance/bloc/attendance_bloc.dart';
import '../modules/bus_attendance/repositories/attendance_repository_interface.dart';
import '../modules/crew/bloc/crew_bloc.dart';
import '../modules/crew/repositories/crew_repository_interface.dart';
import '../modules/crew_attendance/bloc/crew_attendance_bloc.dart';
import '../modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import '../modules/crew_leave/bloc/leave_bloc.dart';
import '../modules/crew_leave/repositories/leave_repository_interface.dart';
import '../modules/gate_pass/repositories/gate_pass_repository_interface.dart';
import '../modules/gate_pass/repositories/mock_gate_pass_repository.dart';
import '../modules/institutions/bloc/institution_bloc.dart';
import '../modules/institutions/repositories/institution_repository_interface.dart';
import '../modules/institutions/repositories/local_institution_repository.dart';
import '../modules/notices/bloc/notices_bloc.dart';
import '../modules/notices/repositories/notice_repository_interface.dart';
import '../modules/notifications/bloc/notifications_bloc.dart';
import '../modules/notifications/repositories/notification_repository_interface.dart';
import '../modules/profile/bloc/profile_bloc.dart';
import '../modules/profile/repositories/profile_repository_interface.dart';
import '../modules/staff_attendance/bloc/staff_attendance_bloc.dart';
import '../modules/staff_attendance/repositories/staff_attendance_repository_interface.dart';
import '../modules/staff_leave/bloc/staff_leave_bloc.dart';
import '../modules/staff_leave/repositories/staff_leave_repository_interface.dart';
import '../modules/students/bloc/roster_bloc.dart';
import '../modules/students/repositories/student_repository_interface.dart';
import '../modules/tasks/bloc/tasks_bloc.dart';
import '../modules/tasks/repositories/task_repository_interface.dart';
import '../modules/trips/bloc/trips_bloc.dart';
import '../modules/trips/models/trip_models.dart';
import '../modules/trips/repositories/trip_repository_interface.dart';
import '../utils/services/cache_service.dart';
import '../utils/services/link_launcher.dart';
import '../utils/services/local_storage_service.dart';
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

  if (AppConfig.isFirebase) {
    registerFirebaseRepositories(getIt);
  } else {
    final demo = store ?? DemoStore();
    final session = MockSession(demo);
    getIt.registerSingleton<DemoStore>(demo);
    getIt.registerSingleton<MockSession>(session);
    getIt.registerLazySingleton<IInstitutionRepository>(() => LocalInstitutionRepository(getIt()));
    getIt.registerLazySingleton<IAuthRepository>(() => MockAuthRepository(session, getIt()));
    getIt.registerLazySingleton<IProfileRepository>(() => MockProfileRepository(session, getIt()));
    getIt.registerLazySingleton<INoticeRepository>(() => MockNoticeRepository(session, getIt()));
    getIt.registerLazySingleton<INotificationRepository>(() => MockNotificationRepository(session, getIt()));
    getIt.registerLazySingleton<IStaffAttendanceRepository>(() => MockStaffAttendanceRepository(session, getIt()));
    getIt.registerLazySingleton<IStaffLeaveRepository>(() => MockStaffLeaveRepository(session, getIt()));
    getIt.registerLazySingleton<ICrewRepository>(() => MockCrewRepository(session, getIt()));
    getIt.registerLazySingleton<IStudentRepository>(() => MockStudentRepository(session, getIt()));
    getIt.registerLazySingleton<ITripRepository>(() => MockTripRepository(session, getIt()));
    getIt.registerLazySingleton<IAttendanceRepository>(() => MockAttendanceRepository(session, getIt()));
    getIt.registerLazySingleton<ICrewAttendanceRepository>(() => MockCrewAttendanceRepository(session, getIt()));
    getIt.registerLazySingleton<ILeaveRepository>(() => MockCrewLeaveRepository(session, getIt()));
    getIt.registerLazySingleton<IGatePassRepository>(() => MockGatePassRepository());
    getIt.registerLazySingleton<IStaffTaskRepository>(() => MockStaffTaskRepository(session, getIt()));
  }

  // BLoCs: global singletons (auth, profile, notifications, the helper's bus context) and screen-scoped factories
  getIt.registerLazySingleton<AuthBloc>(() => AuthBloc(getIt()));
  getIt.registerFactory<InstitutionBloc>(() => InstitutionBloc(getIt())); // one per sign-in screen
  _registerSessionBlocs();
  // office staff
  getIt.registerFactory<StaffAttendanceBloc>(() => StaffAttendanceBloc(getIt()));
  getIt.registerFactory<StaffAttendanceActionBloc>(() => StaffAttendanceActionBloc(getIt()));
  getIt.registerFactory<StaffLeaveBloc>(() => StaffLeaveBloc(getIt()));
  getIt.registerFactory<StaffLeaveFormBloc>(() => StaffLeaveFormBloc(getIt()));
  // both
  getIt.registerFactory<NoticesBloc>(() => NoticesBloc(getIt()));
  getIt.registerFactory<TasksBloc>(() => TasksBloc(getIt()));
  getIt.registerFactory<TaskActionBloc>(() => TaskActionBloc(getIt()));
  // bus helpers
  getIt.registerFactory<RosterBloc>(() => RosterBloc(getIt()));
  getIt.registerFactory<DayTripsBloc>(() => DayTripsBloc(getIt()));
  getIt.registerFactory<TripHistoryBloc>(() => TripHistoryBloc(getIt()));
  getIt.registerFactory<TripActionBloc>(() => TripActionBloc(getIt()));
  getIt.registerFactoryParam<AttendanceBloc, Trip, void>((trip, _) => AttendanceBloc(getIt(), trip));
  getIt.registerFactory<BusAttendanceHistoryBloc>(() => BusAttendanceHistoryBloc(getIt()));
  getIt.registerFactory<CrewAttendanceBloc>(() => CrewAttendanceBloc(getIt()));
  getIt.registerFactory<PunchBloc>(() => PunchBloc(getIt()));
  getIt.registerFactory<LeavesBloc>(() => LeavesBloc(getIt()));
  getIt.registerFactory<CrewLeaveQuotaBloc>(() => CrewLeaveQuotaBloc(getIt()));
  getIt.registerFactory<LeaveFormBloc>(() => LeaveFormBloc(getIt()));
}

void _registerSessionBlocs() {
  getIt.registerLazySingleton<ProfileBloc>(() => ProfileBloc(getIt()));
  getIt.registerLazySingleton<NotificationsBloc>(() => NotificationsBloc(getIt()));
  getIt.registerLazySingleton<CrewBloc>(() => CrewBloc(getIt()));
}

/// Loads the signed-in member's global data (profile, notifications and, for helpers, the bus context).
void loadSessionData(StaffUser user) {
  getIt<ProfileBloc>().add(const LoadData());
  getIt<NotificationsBloc>().add(const WatchNotifications());
  if (user.isHelper) getIt<CrewBloc>().add(const LoadData());
}

/// Forget the previous member's data (sign-out): cached reads and the global BLoCs' state.
void clearSessionData() {
  getIt<CacheService>().clear();
  getIt<ProfileBloc>().add(const ClearData());
  getIt<NotificationsBloc>().add(const WatchNotifications(clear: true));
  getIt<CrewBloc>().add(const ClearData());
}
