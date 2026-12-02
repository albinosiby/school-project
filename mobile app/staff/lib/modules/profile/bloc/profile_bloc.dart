import '../../../core/bloc/data_bloc.dart';
import '../models/profile_models.dart';
import '../repositories/profile_repository_interface.dart';

export '../../../core/bloc/data_bloc.dart';
export '../models/profile_models.dart';

/// Global: the signed-in member's profile (headers, greeting, Profile tab).
class ProfileBloc extends DataBloc<StaffProfile> {
  ProfileBloc(IProfileRepository repo) : super((_) => repo.watch());
}
