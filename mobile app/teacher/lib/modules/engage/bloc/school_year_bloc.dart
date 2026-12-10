import 'dart:async';
import 'package:equatable/equatable.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../utils/exceptions/app_exception.dart';
import '../models/school_year_models.dart';
import '../repositories/school_year_repository.dart';
import 'engage_notice.dart';

class SchoolYearLoadRequested {
  const SchoolYearLoadRequested();
}

class SchoolYearState extends Equatable {
  const SchoolYearState({this.status = EngageStatus.initial, this.rows = const [], this.error});
  final EngageStatus status;
  final List<YearRow> rows;
  final String? error;

  /// Exam papers by day and time.
  List<YearRow> get papers => [for (final r in rows) if (r.isPaper) r]..sort((a, b) => '${a.date} ${a.start}'.compareTo('${b.date} ${b.start}'));
  List<YearRow> get terms => [for (final r in rows) if (r.kind == 'term') r]..sort((a, b) => a.start.compareTo(b.start));

  /// Exams, holidays and school events of the year by first day.
  List<YearRow> get events => [for (final r in rows) if (r.kind == 'exam' || r.kind == 'holiday' || r.kind == 'event') r]..sort((a, b) => a.start.compareTo(b.start));
  List<YearRow> get offs => [for (final r in rows) if (r.isOff && r.line.isNotEmpty) r];

  /// Everything that falls on [iso]: papers, exams, holidays, events, weekly off rules, and a term on its first or last day.
  List<YearRow> on(String iso) => [for (final r in rows) if (r.kind == 'term' ? (r.day == iso || r.lastDay == iso) : r.on(iso)) r];

  @override
  List<Object?> get props => [status, rows, error];
}

/// The academic calendar and exam timetable; reloads when `cal_year` changes.
class SchoolYearBloc extends Bloc<SchoolYearLoadRequested, SchoolYearState> {
  SchoolYearBloc(this._repo) : super(const SchoolYearState()) {
    on<SchoolYearLoadRequested>((e, emit) async {
      if (state.status == EngageStatus.initial) emit(const SchoolYearState(status: EngageStatus.loading));
      try {
        emit(SchoolYearState(status: EngageStatus.loaded, rows: await _repo.getAll()));
      } on AppException catch (err) {
        emit(SchoolYearState(status: EngageStatus.failure, error: err.message));
      }
    });
    _sub = _repo.watch().listen((_) => add(const SchoolYearLoadRequested()));
  }

  final ISchoolYearRepository _repo;
  late final StreamSubscription<void> _sub;

  @override
  Future<void> close() {
    _sub.cancel();
    return super.close();
  }
}
