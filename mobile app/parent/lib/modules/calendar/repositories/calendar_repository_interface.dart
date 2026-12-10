import '../models/calendar_models.dart';

/// The academic calendar of the selected child's grade and the exam timetables of the child's class.
abstract class ICalendarRepository {
  /// Cache-first: emits the cached value (if any), then the fresh value.
  Stream<SchoolYear> watchYear(String childId);
}
