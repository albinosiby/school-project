import 'package:flutter/material.dart';
import 'package:flutter_screenutil/flutter_screenutil.dart';
import '../tokens/app_tokens.dart';

/// The Edvio product logo (graduation cap over students and an open book), on a transparent background.
class AppLogo extends StatelessWidget {
  const AppLogo({super.key, this.size = 48});
  final double size;

  static const asset = 'assets/images/logo.png';

  @override
  Widget build(BuildContext context) => Image.asset(
    asset,
    width: size.r,
    height: size.r,
    fit: BoxFit.contain,
    semanticLabel: 'Edvio logo',
    // tests and builds without the bundled asset fall back to the cap icon
    errorBuilder: (_, _, _) => Icon(Icons.school_rounded, size: size.r * .7, color: C.primary),
  );
}
