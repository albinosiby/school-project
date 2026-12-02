import 'dart:async';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../core/bloc/child_data_bloc.dart' show errorMessage;
import '../models/test_models.dart';
import '../repositories/test_repository_interface.dart';
import 'take_test_events.dart';
import 'take_test_states.dart';

export 'take_test_events.dart';
export 'take_test_states.dart';

/// Taking one live test: the answers, a countdown to the end of the test window (at most `duration` minutes) and
/// the one-off submission. When the time runs out the answers given so far are submitted.
class TakeTestBloc extends Bloc<TakeTestEvent, TakeTestState> {
  TakeTestBloc(this._repo, {required this.test, required this.childId, DateTime Function()? clock, Stream<void>? ticker})
      : _clock = clock ?? DateTime.now,
        super(TakeTestState(remaining: test.remainingAt((clock ?? DateTime.now)()))) {
    _startedAt = _clock();
    on<TakeTestAnswered>((e, emit) {
      if (state.status != TakeStatus.answering && state.status != TakeStatus.failed) return;
      emit(state.copyWith(answers: {...state.answers, e.questionId: e.answer}));
    });
    on<TakeTestTicked>((e, emit) {
      if (state.done || state.busy) return;
      final left = test.remainingAt(_clock());
      emit(state.copyWith(remaining: left, error: state.error));
      if (left == Duration.zero && state.status == TakeStatus.answering) add(const TakeTestSubmitted(auto: true));
    });
    on<TakeTestSubmitted>(_submit);
    _tick = (ticker ?? Stream<void>.periodic(const Duration(seconds: 1))).listen((_) => add(const TakeTestTicked()));
  }

  final ITestRepository _repo;
  final ChildTest test;
  final String childId;
  final DateTime Function() _clock;
  late final DateTime _startedAt;
  late final StreamSubscription<void> _tick;

  Future<void> _submit(TakeTestSubmitted e, Emitter<TakeTestState> emit) async {
    if (state.done || state.busy) return;
    emit(state.copyWith(status: TakeStatus.submitting, auto: e.auto));
    try {
      await _repo.submit(childId: childId, test: test, answers: state.answers, startedAt: _startedAt);
      emit(state.copyWith(status: TakeStatus.submitted));
    } catch (err) {
      emit(state.copyWith(status: TakeStatus.failed, error: errorMessage(err)));
    }
  }

  @override
  Future<void> close() async {
    await _tick.cancel();
    return super.close();
  }
}
