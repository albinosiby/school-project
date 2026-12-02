import 'package:get_it/get_it.dart';
import '../../modules/tests/bloc/tests_bloc.dart';
import '../../modules/tests/repositories/mock_test_repository.dart';
import '../../modules/tests/repositories/test_repository_interface.dart';
import '../../utils/services/cache_service.dart';

/// Registers the online tests module (mock repository; BACKEND=firebase swaps in FirebaseTestRepository).
void registerTestsModule(GetIt getIt) {
  getIt.registerLazySingleton<ITestRepository>(() => MockTestRepository(getIt<CacheService>()));
  getIt.registerFactory<TestsBloc>(() => TestsBloc(getIt()));
}
