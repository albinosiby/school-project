import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import '../../../design_system/design_system.dart';
import '../../../utils/mixins/validation_mixins.dart';
import '../../institutions/bloc/institution_bloc.dart';
import '../../institutions/screens/widgets/school_tile.dart';
import '../bloc/auth_bloc.dart';
import 'widgets/auth_page.dart';

/// Sign-in (the only signed-out screen): search and pick the school, then email + password (or Google).
/// The school is remembered, so it is already filled in next time. Signed in, the guardian goes to Select Student Profile.
/// Needs an [InstitutionBloc] above it (the route provides one).
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> with ValidationMixin {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _schoolSearch = TextEditingController();
  final _schoolFocus = FocusNode();
  bool _schoolMissing = false;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _schoolSearch.dispose();
    _schoolFocus.dispose();
    super.dispose();
  }

  void _pickSchool(Institution school) {
    FocusScope.of(context).unfocus();
    _schoolSearch.clear();
    setState(() => _schoolMissing = false);
    context.read<AuthBloc>().add(const AuthMessageCleared());
    context.read<InstitutionBloc>().add(InstitutionSelected(school));
  }

  void _changeSchool() {
    context.read<AuthBloc>().add(const AuthMessageCleared());
    context.read<InstitutionBloc>().add(const InstitutionCleared());
    _schoolSearch.clear();
    _schoolFocus.requestFocus();
  }

  /// The picked school, or null after flagging the school field.
  Institution? _schoolOrFlag() {
    final school = context.read<InstitutionBloc>().state.selected;
    if (school == null) {
      setState(() => _schoolMissing = true);
      _schoolFocus.requestFocus();
    }
    return school;
  }

  void _submit() {
    final formOk = _form.currentState?.validate() ?? false;
    final school = _schoolOrFlag();
    if (!formOk || school == null) return;
    FocusScope.of(context).unfocus();
    context.read<AuthBloc>().add(
      EmailSignInRequested(schoolId: school.id, email: _email.text.trim(), password: _password.text),
    );
  }

  void _forgot() {
    final invalid = validateEmail(_email.text);
    if (invalid != null) {
      AppDialogs.showSnackBar(context, message: 'Type your email above first, then tap "Forgot password?".');
      return;
    }
    FocusScope.of(context).unfocus();
    context.read<AuthBloc>().add(PasswordResetRequested(_email.text.trim()));
  }

  void _google() {
    final school = _schoolOrFlag();
    if (school == null) return;
    FocusScope.of(context).unfocus();
    context.read<AuthBloc>().add(GoogleSignInRequested(school.id));
  }

  @override
  Widget build(BuildContext context) {
    return AuthPage(
      children: [
        const AuthHeader(title: 'Sign in', subtitle: "Welcome back. Sign in to follow your child's day at school."),
        Text('School', style: T.bodyStrong),
        SizedBox(height: 8.h),
        BlocBuilder<InstitutionBloc, InstitutionState>(
          builder: (context, s) => s.selected != null
              ? _ChosenSchool(s.selected!, onChange: _changeSchool)
              : _SchoolSearch(
                  state: s,
                  controller: _schoolSearch,
                  focusNode: _schoolFocus,
                  missing: _schoolMissing,
                  onChanged: (q) {
                    if (_schoolMissing) setState(() => _schoolMissing = false);
                    context.read<InstitutionBloc>().add(InstitutionQueryChanged(q));
                  },
                  onPick: _pickSchool,
                  onRetry: () => context.read<InstitutionBloc>().add(const InstitutionsRequested()),
                ),
        ),
        SizedBox(height: 20.h),
        BlocBuilder<AuthBloc, AuthState>(
          buildWhen: (a, b) => a.error != b.error || a.resetSentTo != b.resetSentTo,
          builder: (context, s) => Column(
            children: [
              if (s.error != null) AuthBanner(s.error!, key: const Key('login-error'), error: true),
              if (s.resetSentTo != null)
                AuthBanner(
                  'We sent a password reset link to ${s.resetSentTo}. Open it, choose a new password, then sign in. '
                  'No email? Check spam, or ask your school office.',
                  key: const Key('login-reset-sent'),
                ),
            ],
          ),
        ),
        Form(
          key: _form,
          child: Column(
            children: [
              AppTextField(
                key: const Key('login-email'),
                label: 'Email',
                hint: 'you@example.com',
                controller: _email,
                keyboard: TextInputType.emailAddress,
                validator: validateEmail,
              ),
              AppTextField(
                key: const Key('login-password'),
                label: 'Password',
                hint: 'Your password',
                controller: _password,
                obscure: true,
                validator: (v) => (v == null || v.isEmpty) ? 'Password is required' : null,
              ),
            ],
          ),
        ),
        BlocBuilder<AuthBloc, AuthState>(
          buildWhen: (a, b) => a.resetSending != b.resetSending || a.busy != b.busy,
          builder: (context, s) => Align(
            alignment: Alignment.centerRight,
            child: TextButton(
              key: const Key('login-forgot'),
              onPressed: s.resetSending || s.busy ? null : _forgot,
              style: TextButton.styleFrom(minimumSize: Size(0, 40.h)),
              child: s.resetSending
                  ? SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2))
                  : Text('Forgot password?', style: T.bodyStrong.copyWith(color: C.primary)),
            ),
          ),
        ),
        SizedBox(height: 8.h),
        BlocBuilder<AuthBloc, AuthState>(
          buildWhen: (a, b) => a.busy != b.busy || a.method != b.method,
          builder: (context, s) => Column(
            children: [
              AppButton('Sign in', key: const Key('login-submit'), busy: s.busy, onPressed: _submit),
              SizedBox(height: 16.h),
              const OrDivider('or'),
              SizedBox(height: 16.h),
              AppButton(
                'Continue with Google',
                key: const Key('login-google'),
                kind: BtnKind.outline,
                icon: Icons.g_mobiledata_rounded,
                onPressed: s.busy ? null : _google,
              ),
            ],
          ),
        ),
        SizedBox(height: 14.h),
        Text('Use the email your school registered for you', style: T.small, textAlign: TextAlign.center),
      ],
    );
  }
}

/// School search with suggestions below it: type part of the name (or city / board), tap a school to pick it.
class _SchoolSearch extends StatelessWidget {
  const _SchoolSearch({
    required this.state,
    required this.controller,
    required this.focusNode,
    required this.missing,
    required this.onChanged,
    required this.onPick,
    required this.onRetry,
  });
  final InstitutionState state;
  final TextEditingController controller;
  final FocusNode focusNode;
  final bool missing;
  final ValueChanged<String> onChanged;
  final ValueChanged<Institution> onPick;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final typed = state.query.trim();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        TextField(
          key: const Key('school-search'),
          controller: controller,
          focusNode: focusNode,
          onChanged: onChanged,
          textInputAction: TextInputAction.search,
          style: T.bodyStrong.copyWith(fontWeight: FontWeight.w500),
          decoration: InputDecoration(
            hintText: 'Search your school name',
            prefixIcon: Icon(Icons.account_balance_outlined, color: C.primary, size: 22.r),
            suffixIcon: typed.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Clear',
                    icon: Icon(Icons.close_rounded, size: 20.r, color: C.muted),
                    onPressed: () {
                      controller.clear();
                      onChanged('');
                    },
                  ),
            errorText: missing ? 'Search and pick your school first' : null,
          ),
        ),
        if (typed.isNotEmpty) ...[SizedBox(height: 8.h), _suggestions(typed)],
      ],
    );
  }

  Widget _suggestions(String typed) {
    if (state.institutions.isEmpty) {
      return switch (state.status) {
        LoadStatus.loading => Padding(
          key: const Key('school-loading'),
          padding: EdgeInsets.symmetric(vertical: 12.h),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              SizedBox(width: 16.r, height: 16.r, child: const CircularProgressIndicator(strokeWidth: 2)),
              SizedBox(width: 10.w),
              Text('Loading schools…', style: T.small),
            ],
          ),
        ),
        LoadStatus.error => _Note(
          key: const Key('school-error'),
          state.error ?? 'Could not load the list of schools.',
          action: TextButton(
            onPressed: onRetry,
            child: Text('Retry', style: T.bodyStrong.copyWith(color: C.primary)),
          ),
        ),
        LoadStatus.loaded => _Note(
          key: const Key('school-empty'),
          'No schools have joined yet. Ask your school office for help.',
          action: TextButton(
            onPressed: onRetry,
            child: Text('Refresh', style: T.bodyStrong.copyWith(color: C.primary)),
          ),
        ),
      };
    }
    final list = state.suggestions;
    if (list.isEmpty) {
      return _Note(
        key: const Key('school-no-match'),
        'No school matches "$typed". Try another part of the name or the city.',
      );
    }
    return Container(
      key: const Key('school-suggestions'),
      decoration: BoxDecoration(
        color: C.bg,
        borderRadius: BorderRadius.circular(R.lg),
        border: Border.all(color: C.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: Column(
        children: [
          for (final (n, i) in list.indexed) ...[
            if (n > 0) const Divider(height: 1, color: C.border),
            _Suggestion(i, key: ValueKey('school-${i.id}'), onTap: () => onPick(i)),
          ],
        ],
      ),
    );
  }
}

/// One suggested school: logo, name and "city • board".
class _Suggestion extends StatelessWidget {
  const _Suggestion(this.school, {super.key, required this.onTap});
  final Institution school;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Material(
    color: Colors.transparent,
    child: InkWell(
      onTap: onTap,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: 12.w, vertical: 10.h),
        child: Row(
          children: [
            SchoolLogo(school, size: 36),
            SizedBox(width: 12.w),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(school.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: T.bodyStrong),
                  if (school.subtitle.isNotEmpty)
                    Text(school.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.small),
                ],
              ),
            ),
            Icon(Icons.north_west_rounded, size: 16.r, color: C.muted),
          ],
        ),
      ),
    ),
  );
}

/// A short grey message under the search box (no match, loading failed), with an optional action.
class _Note extends StatelessWidget {
  const _Note(this.text, {super.key, this.action});
  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Container(
    padding: EdgeInsets.fromLTRB(12.w, 10.h, 4.w, 10.h),
    decoration: BoxDecoration(color: C.panel, borderRadius: BorderRadius.circular(R.lg)),
    child: Row(
      children: [
        Expanded(child: Text(text, style: T.small)),
        ?action,
      ],
    ),
  );
}

/// The picked school with a "Change" link back to the search box.
class _ChosenSchool extends StatelessWidget {
  const _ChosenSchool(this.school, {required this.onChange});
  final Institution school;
  final VoidCallback onChange;

  @override
  Widget build(BuildContext context) => Container(
    key: const Key('login-school'),
    padding: EdgeInsets.fromLTRB(12.w, 12.h, 4.w, 12.h),
    decoration: BoxDecoration(
      color: C.panel,
      borderRadius: BorderRadius.circular(R.lg),
      border: Border.all(color: C.panelBorder),
    ),
    child: Row(
      children: [
        SchoolLogo(school, size: 40),
        SizedBox(width: 12.w),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(school.name, maxLines: 2, overflow: TextOverflow.ellipsis, style: T.h3),
              if (school.subtitle.isNotEmpty) ...[
                SizedBox(height: 2.h),
                Text(school.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.small),
              ],
            ],
          ),
        ),
        TextButton(
          key: const Key('login-change-school'),
          onPressed: onChange,
          child: Text('Change', style: T.bodyStrong.copyWith(color: C.primary)),
        ),
      ],
    ),
  );
}
