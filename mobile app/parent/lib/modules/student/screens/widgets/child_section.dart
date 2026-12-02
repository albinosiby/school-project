import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../../core/bloc/child_data_bloc.dart';
import '../../../../design_system/design_system.dart';

/// Loads one [ChildDataBloc] for [childId] and builds a non-scrolling section from its data, for use inside an
/// outer list (the student profile tabs). Shows a quiet placeholder while loading and a retry line on error.
class ChildSection<B extends ChildDataBloc<D>, D> extends StatelessWidget {
  const ChildSection({super.key, required this.childId, required this.create, required this.builder});
  final String childId;
  final B Function() create;
  final Widget Function(BuildContext context, D data) builder;

  @override
  Widget build(BuildContext context) => BlocProvider<B>(
    key: ValueKey('$B:$childId'),
    create: (_) => create()..add(LoadChildData(childId)),
    child: BlocBuilder<B, DataState<D>>(
      builder: (context, state) {
        if (state.hasError) {
          return AppCard(
            radius: R.xl,
            padding: EdgeInsets.all(14.r),
            child: Row(
              children: [
                Expanded(child: Text(state.error ?? 'Could not load this section.', style: T.small)),
                TextButton(onPressed: () => context.read<B>().add(LoadChildData(childId)), child: const Text('Retry')),
              ],
            ),
          );
        }
        final data = state.data;
        if (data == null) {
          return Semantics(
            label: 'Loading',
            child: Container(
              height: 120.h,
              margin: EdgeInsets.only(bottom: 12.h),
              decoration: BoxDecoration(
                color: C.surface,
                borderRadius: BorderRadius.circular(R.xl),
                border: Border.all(color: C.border),
              ),
            ),
          );
        }
        return builder(context, data);
      },
    ),
  );
}
