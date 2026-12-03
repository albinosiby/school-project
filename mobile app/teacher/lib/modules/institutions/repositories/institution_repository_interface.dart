import 'dart:convert';
import '../../../constants/app_constants.dart';
import '../../../utils/services/local_storage_service.dart';
import '../models/institution.dart';

/// The schools a teacher can sign in to, and the one they chose (remembered on the device).
abstract class IInstitutionRepository {
  /// Stale-while-revalidate: emits the list saved on the device at once (when there is one), then the fresh list.
  /// Errors only when nothing was saved and the fetch fails.
  Stream<List<Institution>> watchInstitutions();

  /// The school chosen last time, or null.
  Institution? get chosen;

  /// Remembers [institution] for the next sign-in.
  Future<void> choose(Institution institution);

  /// The saved badge of school [id] (the chosen one or an entry of the saved list), or null when unknown.
  Institution? byId(String id);
}

/// Shared storage of both backends: the last list and the chosen school are JSON in shared preferences.
abstract class CachedInstitutionRepository implements IInstitutionRepository {
  CachedInstitutionRepository(this.storage);
  final LocalStorageService storage;

  /// Loads the list from the backend.
  Future<List<Institution>> fetch();

  List<Institution>? get cached {
    final raw = storage.getString(AppConstants.institutionsCacheKey);
    if (raw == null) return null;
    try {
      return Institution.listFromJson(jsonDecode(raw));
    } on FormatException {
      return null;
    }
  }

  @override
  Stream<List<Institution>> watchInstitutions() async* {
    final saved = cached;
    if (saved != null && saved.isNotEmpty) yield saved;
    final List<Institution> fresh;
    try {
      fresh = await fetch();
    } catch (_) {
      // keep the saved list on screen; only fail when there is nothing to show
      if (saved != null && saved.isNotEmpty) return;
      rethrow;
    }
    await storage.setString(AppConstants.institutionsCacheKey, jsonEncode([for (final i in fresh) i.toJson()]));
    // the chosen school's badge follows the directory (new name or logo)
    final current = chosen;
    if (current != null) {
      for (final i in fresh) {
        if (i.id == current.id && i != current) await choose(i);
      }
    }
    if (saved == null || !_same(saved, fresh)) yield fresh;
  }

  static bool _same(List<Institution> a, List<Institution> b) {
    if (a.length != b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i] != b[i]) return false;
    }
    return true;
  }

  @override
  Institution? get chosen {
    final raw = storage.getString(AppConstants.chosenInstitutionKey);
    if (raw == null) return null;
    try {
      return Institution.fromJson(jsonDecode(raw));
    } on FormatException {
      return null;
    }
  }

  @override
  Future<void> choose(Institution institution) =>
      storage.setString(AppConstants.chosenInstitutionKey, jsonEncode(institution.toJson()));

  @override
  Institution? byId(String id) {
    final current = chosen;
    if (current != null && current.id == id) return current;
    for (final i in cached ?? const <Institution>[]) {
      if (i.id == id) return i;
    }
    return null;
  }
}
