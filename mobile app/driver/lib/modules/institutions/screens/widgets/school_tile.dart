import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';
import '../../models/institution.dart';

/// The school's logo ([Institution.logoUrl]) or a school icon tile when it has none (or it does not load).
class SchoolLogo extends StatelessWidget {
  const SchoolLogo(this.institution, {super.key, this.size = 44});
  final Institution institution;
  final double size;

  @override
  Widget build(BuildContext context) {
    final fallback = IconTile(Icons.account_balance_rounded, size: size);
    if (institution.logoUrl.isEmpty) return fallback;
    return ClipRRect(
      borderRadius: BorderRadius.circular(R.md),
      child: Container(
        width: size.r,
        height: size.r,
        color: C.surface,
        child: Image.network(
          institution.logoUrl,
          fit: BoxFit.contain,
          semanticLabel: '${institution.name} logo',
          errorBuilder: (_, _, _) => fallback,
        ),
      ),
    );
  }
}
