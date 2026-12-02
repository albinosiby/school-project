import 'package:flutter/material.dart';
import '../../../../design_system/design_system.dart';

/// Track-style segmented control that scrolls sideways when its labels don't fit (the Academics sections).
/// The selected segment is a white thumb on the grey track, as the teacher app's segmented controls; it is
/// scrolled into view when the section changes.
class AcademicSectionsBar extends StatefulWidget {
  const AcademicSectionsBar({super.key, required this.items, required this.value, required this.onChanged});
  final List<(String, IconData)> items;
  final String value;
  final ValueChanged<String> onChanged;

  @override
  State<AcademicSectionsBar> createState() => _AcademicSectionsBarState();
}

class _AcademicSectionsBarState extends State<AcademicSectionsBar> {
  final _selected = GlobalKey();

  @override
  void initState() {
    super.initState();
    _reveal();
  }

  @override
  void didUpdateWidget(AcademicSectionsBar old) {
    super.didUpdateWidget(old);
    if (old.value != widget.value) _reveal();
  }

  void _reveal() => WidgetsBinding.instance.addPostFrameCallback((_) {
    final ctx = _selected.currentContext;
    if (ctx != null && mounted) {
      Scrollable.ensureVisible(ctx, alignment: .5, duration: const Duration(milliseconds: 200));
    }
  });

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.all(4.r),
    decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(R.md)),
    child: SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: Row(
        children: [
          for (final (label, icon) in widget.items)
            Builder(
              builder: (context) {
                final on = label == widget.value;
                return Semantics(
                  button: true,
                  selected: on,
                  child: InkWell(
                    key: on ? _selected : null,
                    borderRadius: BorderRadius.circular(R.sm),
                    onTap: () => widget.onChanged(label),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 150),
                      constraints: BoxConstraints(minHeight: 40.h),
                      padding: EdgeInsets.symmetric(horizontal: 12.w),
                      decoration: BoxDecoration(
                        color: on ? C.bg : Colors.transparent,
                        borderRadius: BorderRadius.circular(R.sm),
                        boxShadow: on ? [BoxShadow(color: C.ink.withValues(alpha: .08), blurRadius: 6, offset: const Offset(0, 1))] : null,
                      ),
                      child: Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(icon, size: 16.r, color: on ? C.primary : C.slate),
                          SizedBox(width: 6.w),
                          Text(
                            label,
                            style: T.smallStrong.copyWith(fontSize: 13.sp, color: on ? C.primary : C.slate, fontWeight: on ? FontWeight.w700 : FontWeight.w500),
                          ),
                        ],
                      ),
                    ),
                  ),
                );
              },
            ),
        ],
      ),
    ),
  );
}
