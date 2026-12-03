import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';

/// Shared layout of the sign-in screens (as in the teacher app): app logo, heading and form centred on the screen (scrolls when the keyboard needs the room).
class AuthScaffold extends StatelessWidget {
  const AuthScaffold({super.key, required this.title, required this.subtitle, required this.child, this.onBack, this.eyebrow});
  final String title, subtitle;
  final String? eyebrow;
  final Widget child;
  final VoidCallback? onBack;

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: C.bg,
    body: SafeArea(
      child: Stack(
        children: [
          // the logo, heading and form sit in the middle of the screen; they scroll when the keyboard leaves no room
          LayoutBuilder(
            builder: (context, box) => SingleChildScrollView(
              padding: EdgeInsets.symmetric(horizontal: 24.w, vertical: 24.h),
              child: ConstrainedBox(
                constraints: BoxConstraints(minHeight: (box.maxHeight - 48.h).clamp(0.0, double.infinity)),
                child: Center(
                  child: ConstrainedBox(
                    constraints: BoxConstraints(maxWidth: 440.w),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        if (onBack != null) SizedBox(height: 32.h),
                        const Center(child: AppLogo(size: 88)),
                        SizedBox(height: 20.h),
                        if (eyebrow != null) ...[Text(eyebrow!, style: T.caps, textAlign: TextAlign.center), SizedBox(height: 4.h)],
                        Semantics(header: true, child: Text(title, style: T.title, textAlign: TextAlign.center)),
                        SizedBox(height: 6.h),
                        Text(subtitle, style: T.body, textAlign: TextAlign.center),
                        SizedBox(height: 28.h),
                        child,
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
          if (onBack != null)
            Positioned(
              left: 8.w,
              top: 4.h,
              child: IconButton(tooltip: 'Back', onPressed: onBack, icon: Icon(Icons.arrow_back_rounded, color: C.ink, size: 24.r)),
            ),
        ],
      ),
    ),
  );
}

/// Inline error / info message above the form fields.
class AuthBanner extends StatelessWidget {
  const AuthBanner(this.message, {super.key, this.error = false});
  final String message;
  final bool error;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Container(
      width: double.infinity,
      margin: EdgeInsets.only(bottom: 16.h),
      padding: EdgeInsets.all(12.r),
      decoration: BoxDecoration(color: error ? C.dangerSoft : C.successSoft, borderRadius: BorderRadius.circular(R.md)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(error ? Icons.error_outline_rounded : Icons.mark_email_read_outlined, size: 18.r, color: error ? C.danger : C.successDark),
          SizedBox(width: 8.w),
          Expanded(child: Text(message, style: T.small.copyWith(color: error ? C.danger : C.successDark, fontWeight: FontWeight.w600))),
        ],
      ),
    ),
  );
}
