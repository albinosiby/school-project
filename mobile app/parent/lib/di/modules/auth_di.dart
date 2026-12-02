import 'package:get_it/get_it.dart';
import '../../utils/services/cache_service.dart';
import '../../modules/auth/bloc/auth_bloc.dart';
import '../../modules/auth/repositories/auth_repository_interface.dart';
import '../../modules/auth/repositories/mock_auth_repository.dart';
import '../../modules/family/bloc/family_bloc.dart';
import '../../modules/family/repositories/family_repository_interface.dart';
import '../../modules/family/repositories/mock_family_repository.dart';
import '../../modules/institutions/bloc/institution_bloc.dart';
import '../../modules/institutions/repositories/institution_repository_interface.dart';
import '../../modules/institutions/repositories/local_institution_repository.dart';

/// Registers the sign-in modules' repositories (interface -> implementation) and BLoCs.
/// Local backend here; BACKEND=firebase swaps the repositories in firebase_repositories.dart.
void registerAuthModule(GetIt getIt) {
  getIt.registerLazySingleton<IInstitutionRepository>(
    () => LocalInstitutionRepository(getIt()),
  );
  getIt.registerLazySingleton<IAuthRepository>(
    () => MockAuthRepository(getIt()),
  );
  getIt.registerLazySingleton<IFamilyRepository>(
    () => MockFamilyRepository(getIt<CacheService>()),
  );
  getIt.registerLazySingleton<AuthBloc>(() => AuthBloc(getIt()));
  getIt.registerLazySingleton<FamilyBloc>(() => FamilyBloc(getIt()));
  getIt.registerFactory<InstitutionBloc>(() => InstitutionBloc(getIt()));
}
