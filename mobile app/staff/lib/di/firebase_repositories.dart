import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:get_it/get_it.dart';
import 'package:school_sync/school_sync.dart';
import '../config/app_config.dart';
import '../modules/auth/repositories/auth_repository_interface.dart';
import '../modules/auth/repositories/firebase_auth_repository.dart';
import '../modules/bus_attendance/repositories/attendance_repository_interface.dart';
import '../modules/bus_attendance/repositories/firebase_attendance_repository.dart';
import '../modules/crew/repositories/crew_repository_interface.dart';
import '../modules/crew/repositories/firebase_crew_repository.dart';
import '../modules/crew_attendance/repositories/crew_attendance_repository_interface.dart';
import '../modules/crew_attendance/repositories/firebase_crew_attendance_repository.dart';
import '../modules/crew_leave/repositories/firebase_leave_repository.dart';
import '../modules/crew_leave/repositories/leave_repository_interface.dart';
import '../modules/gate_pass/repositories/firebase_gate_pass_repository.dart';
import '../modules/gate_pass/repositories/gate_pass_repository_interface.dart';
import '../modules/institutions/repositories/firebase_institution_repository.dart';
import '../modules/institutions/repositories/institution_repository_interface.dart';
import '../modules/notices/repositories/firebase_notice_repository.dart';
import '../modules/notices/repositories/notice_repository_interface.dart';
import '../modules/notifications/repositories/firebase_notification_repository.dart';
import '../modules/notifications/repositories/notification_repository_interface.dart';
import '../modules/profile/repositories/firebase_profile_repository.dart';
import '../modules/profile/repositories/profile_repository_interface.dart';
import '../modules/staff_attendance/repositories/firebase_staff_attendance_repository.dart';
import '../modules/staff_attendance/repositories/staff_attendance_repository_interface.dart';
import '../modules/staff_leave/repositories/firebase_staff_leave_repository.dart';
import '../modules/staff_leave/repositories/staff_leave_repository_interface.dart';
import '../modules/students/repositories/firebase_student_repository.dart';
import '../modules/students/repositories/student_repository_interface.dart';
import '../modules/tasks/repositories/firebase_task_repository.dart';
import '../modules/tasks/repositories/task_repository_interface.dart';
import '../modules/trips/repositories/firebase_trip_repository.dart';
import '../modules/trips/repositories/trip_repository_interface.dart';
import '../utils/services/firebase/push_notification_service.dart';
import '../utils/services/firebase/staff_session.dart';
import '../utils/services/local_storage_service.dart';

/// BACKEND=firebase: Firestore repositories (data contract sections 1, 12 and 14). Same interfaces as the mock ones.
/// Tests pass a [session] built on fake Firestore / Auth and no [push].
void registerFirebaseRepositories(GetIt getIt, {StaffSession? session, PushNotificationService? push, bool withPush = true}) {
  final s = session ?? StaffSession();
  final p = push ?? (withPush ? PushNotificationService() : null);
  getIt.registerSingleton<StaffSession>(s);
  if (p != null) getIt.registerSingleton<PushNotificationService>(p);
  // the public school directory of sign-in (no session needed); its cache lives in shared preferences
  getIt.registerLazySingleton<IInstitutionRepository>(() => FirebaseInstitutionRepository(getIt<LocalStorageService>()));
  getIt.registerLazySingleton<IAuthRepository>(() => FirebaseAuthRepository(s, p));
  getIt.registerLazySingleton<IProfileRepository>(
    () => FirebaseProfileRepository(
      s,
      // builds the member's own HR card (staff_self) on the server when it is missing
      buildStaffCard: () => MobileSchoolClient(
        auth: FirebaseAuth.instance,
        db: FirebaseFirestore.instance,
        emulator: AppConfig.useEmulator,
        emulatorHost: AppConfig.emulatorHost,
        emulatorUsb: AppConfig.emulatorUsb,
      ).call('getMobileSchoolContext', {'refreshAttendance': true}),
    ),
  );
  getIt.registerLazySingleton<INoticeRepository>(() => FirebaseNoticeRepository(s));
  getIt.registerLazySingleton<INotificationRepository>(() => FirebaseNotificationRepository(s));
  getIt.registerLazySingleton<IStaffAttendanceRepository>(() => FirebaseStaffAttendanceRepository(s));
  getIt.registerLazySingleton<IStaffLeaveRepository>(() => FirebaseStaffLeaveRepository(s));
  getIt.registerLazySingleton<ICrewRepository>(() => FirebaseCrewRepository(s));
  getIt.registerLazySingleton<IStudentRepository>(() => FirebaseStudentRepository(s));
  getIt.registerLazySingleton<ITripRepository>(() => FirebaseTripRepository(s));
  getIt.registerLazySingleton<IAttendanceRepository>(() => FirebaseAttendanceRepository(s));
  getIt.registerLazySingleton<ICrewAttendanceRepository>(() => FirebaseCrewAttendanceRepository(s));
  getIt.registerLazySingleton<ILeaveRepository>(() => FirebaseLeaveRepository(s));
  getIt.registerLazySingleton<IGatePassRepository>(() => FirebaseGatePassRepository(s));
  getIt.registerLazySingleton<IStaffTaskRepository>(() => FirebaseStaffTaskRepository(s));
}
