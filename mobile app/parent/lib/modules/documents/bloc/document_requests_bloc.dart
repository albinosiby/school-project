import '../../../core/bloc/child_data_bloc.dart';
import '../models/document_request_models.dart';
import '../repositories/document_request_repository_interface.dart';

export '../../../core/bloc/child_data_bloc.dart' show ChildDataEvent, LoadChildData, RefreshChildData;

typedef DocumentRequestsState = DataState<List<DocRequest>>;

/// The selected child's document requests; uploads go through the repository and come back on its stream.
class DocumentRequestsBloc extends ChildDataBloc<List<DocRequest>> {
  DocumentRequestsBloc(IDocumentRequestRepository repo) : super(repo.watchRequests);
}
