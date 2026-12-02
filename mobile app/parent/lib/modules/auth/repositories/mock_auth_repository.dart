import '../../../constants/app_constants.dart';
import '../../../di/demo_data.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../../../utils/mixins/validation_mixins.dart';
import '../../../utils/services/local_storage_service.dart';
import '../../../utils/services/mock_latency.dart';
import '../../family/models/family_models.dart';
import 'auth_demo_data.dart';
import 'auth_repository_interface.dart';

/// Accepts the demo guardian only ([DemoData.demoEmail] / [DemoData.demoPassword], or Google), who belongs to
/// [AuthDemoData.schoolId]. The session is kept in local storage.
class MockAuthRepository with ValidationMixin implements IAuthRepository {
  MockAuthRepository(this._storage);
  final LocalStorageService _storage;

  /// Emails a reset link was "sent" to (for tests).
  final List<String> resetEmails = [];

  static AppException otherSchool() => AppException(
    message: 'This account belongs to a different school. Choose the right school and try again.',
    statusCode: 403,
  );

  @override
  Future<Guardian> signInWithEmail({required String schoolId, required String email, required String password}) async {
    await MockLatency.wait();
    if (email.trim().toLowerCase() != DemoData.demoEmail || password != DemoData.demoPassword) {
      throw AppException(message: 'Incorrect email or password.', statusCode: 401);
    }
    if (schoolId != AuthDemoData.schoolId) throw otherSchool();
    return _startSession();
  }

  @override
  Future<Guardian?> signInWithGoogle({required String schoolId}) async {
    await MockLatency.wait();
    if (schoolId != AuthDemoData.schoolId) throw otherSchool();
    return _startSession();
  }

  @override
  Future<void> sendPasswordReset(String email) async {
    final invalid = validateEmail(email);
    if (invalid != null) throw AppException(message: '$invalid.');
    await MockLatency.wait();
    resetEmails.add(email.trim());
  }

  Future<Guardian> _startSession() async {
    await _storage.setString(AppConstants.sessionKey, DemoData.guardian.id);
    return DemoData.guardian;
  }

  @override
  Future<Guardian?> currentGuardian() async =>
      _storage.getString(AppConstants.sessionKey) == DemoData.guardian.id ? DemoData.guardian : null;

  @override
  Future<void> logout() => _storage.remove(AppConstants.sessionKey);
}
