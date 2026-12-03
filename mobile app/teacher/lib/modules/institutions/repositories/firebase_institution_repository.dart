import 'dart:async';
import 'package:cloud_functions/cloud_functions.dart';
import '../../../config/app_config.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../models/institution.dart';
import 'institution_repository_interface.dart';

/// BACKEND=firebase: the public school directory from the `listInstitutions` callable (asia-south1, no sign-in needed).
class FirebaseInstitutionRepository extends CachedInstitutionRepository {
  FirebaseInstitutionRepository(super.storage, {Future<Object?> Function()? call}) : _call = call ?? _callable;

  final Future<Object?> Function() _call;

  static Future<Object?> _callable() async {
    final functions = FirebaseFunctions.instanceFor(region: 'asia-south1');
    if (AppConfig.useEmulator) {
      functions.useFunctionsEmulator(AppConfig.emulatorHost, 5001, automaticHostMapping: !AppConfig.emulatorUsb);
    }
    final result = await functions
        .httpsCallable('listInstitutions', options: HttpsCallableOptions(timeout: const Duration(seconds: 30)))
        .call<Object?>();
    return result.data;
  }

  @override
  Future<List<Institution>> fetch() async {
    final Object? data;
    try {
      data = await _call().timeout(const Duration(seconds: 35));
    } on TimeoutException {
      throw AppException(message: 'The school list is taking too long to load. Check your connection and try again.');
    } on FirebaseFunctionsException catch (e) {
      throw AppException(
        message: e.code == 'unavailable' || e.code == 'deadline-exceeded'
            ? 'No internet connection. Check your network and try again.'
            : 'Could not load the list of schools. Try again.',
      );
    }
    return Institution.listFromJson(data is Map ? data['institutions'] : null);
  }
}
