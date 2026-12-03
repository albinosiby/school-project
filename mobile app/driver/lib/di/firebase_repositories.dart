import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:get_it/get_it.dart';
import 'package:school_sync/school_sync.dart';
import '../config/app_config.dart';
import '../modules/attendance/repositories/attendance_repository_interface.dart';
import '../modules/attendance/repositories/firebase_attendance_repository.dart';
import '../modules/auth/repositories/auth_repository_interface.dart';
import '../modules/auth/repositories/firebase_auth_repository.dart';
import '../modules/crew/repositories/crew_repository_interface.dart';
import '../modules/crew/repositories/firebase_crew_repository.dart';
import '../modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import '../modules/crew_attendance/repositories/firebase_crew_attendance_repository.dart';
import '../modules/institutions/repositories/firebase_institution_repository.dart';
import '../modules/institutions/repositories/institution_repository_interface.dart';
import '../modules/leave/repositories/firebase_leave_repository.dart';
import '../modules/leave/repositories/leave_repository_interface.dart';
import '../modules/live_location/repositories/firebase_live_location_repository.dart';
import '../modules/live_location/repositories/live_location_repository_interface.dart';
import '../modules/notices/repositories/firebase_notice_repository.dart';
import '../modules/notices/repositories/notice_repository_interface.dart';
import '../modules/students/repositories/firebase_student_repository.dart';
import '../modules/students/repositories/student_repository_interface.dart';
import '../modules/trips/repositories/firebase_trip_repository.dart';
import '../modules/trips/repositories/trip_repository_interface.dart';
import '../utils/services/firebase/crew_session.dart';
import '../utils/services/firebase/push_notification_service.dart';
import '../utils/services/local_storage_service.dart';

/// BACKEND=firebase: Firestore repositories (data contract section 14). Same interfaces as the mock ones.
/// Push notifications (FCM) come with it; tests pass a [session] on fake Firestore / Auth and a fake or no-op [push].
void registerFirebaseRepositories(GetIt getIt, {CrewSession? session, IPushNotificationService? push}) {
  final s = session ?? CrewSession();
  final p = push ?? PushNotificationService();
  getIt.registerSingleton<CrewSession>(s);
  getIt.registerSingleton<IPushNotificationService>(p);
  // the public school directory (listInstitutions callable), cached on the device for the next start
  getIt.registerLazySingleton<IInstitutionRepository>(() => FirebaseInstitutionRepository(getIt<LocalStorageService>()));
  getIt.registerLazySingleton<IAuthRepository>(() => FirebaseAuthRepository(s, p));
  getIt.registerLazySingleton<ICrewRepository>(
    () => FirebaseCrewRepository(
      s,
      // builds the driver's own HR card (staff_self) on the server when the office saved the profile before it existed
      buildStaffCard: () => MobileSchoolClient(
        auth: FirebaseAuth.instance,
        db: FirebaseFirestore.instance,
        emulator: AppConfig.useEmulator,
        emulatorHost: AppConfig.emulatorHost,
        emulatorUsb: AppConfig.emulatorUsb,
      ).call('getMobileSchoolContext', {'refreshAttendance': true}),
    ),
  );
  getIt.registerLazySingleton<IStudentRepository>(() => FirebaseStudentRepository(s));
  getIt.registerLazySingleton<ITripRepository>(() => FirebaseTripRepository(s));
  getIt.registerLazySingleton<IAttendanceRepository>(() => FirebaseAttendanceRepository(s));
  getIt.registerLazySingleton<ICrewAttendanceRepository>(() => FirebaseCrewAttendanceRepository(s));
  getIt.registerLazySingleton<ILeaveRepository>(() => FirebaseLeaveRepository(s));
  getIt.registerLazySingleton<INoticeRepository>(() => FirebaseNoticeRepository(s));
  getIt.registerLazySingleton<ILiveLocationRepository>(() => FirebaseLiveLocationRepository(s));
}
