import 'package:equatable/equatable.dart';

/// A school's public badge from the `listInstitutions` callable (website/functions/institutions.js): the staff member
/// picks one before signing in.
class Institution extends Equatable {
  const Institution({
    required this.id,
    required this.name,
    this.short = '',
    this.city = '',
    this.board = '',
    this.affiliation = '',
    this.logoUrl = '',
  });

  final String id, name, short, city, board, affiliation, logoUrl;

  /// "Pune • CBSE" (either part may be missing).
  String get subtitle => [city, board].where((s) => s.isNotEmpty).join(' • ');

  /// Case-insensitive search over the name, short name, city and board.
  bool matches(String query) {
    final q = query.trim().toLowerCase();
    if (q.isEmpty) return true;
    return [name, short, city, board].any((s) => s.toLowerCase().contains(q));
  }

  static String _str(Object? v) => v is String ? v.trim() : '';

  /// Null when the entry has no id or name.
  static Institution? fromJson(Object? json) {
    if (json is! Map) return null;
    final id = _str(json['id']), name = _str(json['name']);
    if (id.isEmpty || name.isEmpty) return null;
    return Institution(
      id: id,
      name: name,
      short: _str(json['short']),
      city: _str(json['city']),
      board: _str(json['board']),
      affiliation: _str(json['affiliation']),
      logoUrl: _str(json['logoUrl']),
    );
  }

  Map<String, String> toJson() => {
    'id': id,
    'name': name,
    'short': short,
    'city': city,
    'board': board,
    'affiliation': affiliation,
    'logoUrl': logoUrl,
  };

  /// Every valid entry of a JSON list, in order.
  static List<Institution> listFromJson(Object? json) =>
      json is List ? [for (final e in json) ?Institution.fromJson(e)] : const [];

  @override
  List<Object?> get props => [id, name, short, city, board, affiliation, logoUrl];
}
