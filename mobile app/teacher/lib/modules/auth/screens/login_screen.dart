import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:go_router/go_router.dart';
import '../../../config/routes/routes.dart';
import '../../../design_system/design_system.dart';
import '../../institutions/bloc/institution_bloc.dart';
import '../../institutions/screens/widgets/school_tile.dart';
import '../bloc/auth_bloc.dart';
import '../bloc/auth_events.dart';
import '../bloc/auth_states.dart';
import '../models/auth_models.dart';
import 'widgets/auth_scaffold.dart';

/// The only screen before Home: search and pick the school, then email + password (or Google with the email the
/// school registered). The school is remembered, so it is already filled in next time. The router redirect moves to
/// Home as soon as the session is authenticated. Needs an [InstitutionBloc] above it (the route provides one).
class LoginScreen extends StatefulWidget {
  const LoginScreen({super.key});
  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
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
    context.read<AuthBloc>().add(AuthSignInRequested(schoolId: school.id, email: _email.text.trim(), password: _password.text));
  }

  void _google() {
    final school = _schoolOrFlag();
    if (school == null) return;
    FocusScope.of(context).unfocus();
    context.read<AuthBloc>().add(AuthGoogleSignInRequested(school.id));
  }

  @override
  Widget build(BuildContext context) => AuthScaffold(
        title: 'Welcome back',
        subtitle: 'Pick your school, then sign in with the email your school registered for you.',
        child: BlocBuilder<AuthBloc, AuthState>(
          builder: (context, s) => Form(
            key: _form,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              if (s.error != null) AuthBanner(s.error!, key: const Key('login-error'), error: true),
              Text('School', style: T.smallStrong.copyWith(color: C.slate)),
              SizedBox(height: 6.h),
              BlocBuilder<InstitutionBloc, InstitutionState>(
                builder: (context, i) => i.selected != null
                    ? _ChosenSchool(i.selected!, onChange: s.busy ? null : _changeSchool)
                    : _SchoolSearch(
                        state: i,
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
              SizedBox(height: 14.h),
              AppTextField(key: const Key('login-email'), label: 'School email', hint: 'name@school.edu', controller: _email, keyboard: TextInputType.emailAddress, validator: AuthValidators.email),
              AppTextField(key: const Key('login-password'), label: 'Password', hint: 'Enter your password', controller: _password, obscure: true, validator: AuthValidators.password),
              Align(
                alignment: Alignment.centerRight,
                child: TextButton(
                  key: const Key('login-forgot'),
                  onPressed: () => context.push(RoutePaths.forgotPassword),
                  child: Text('Forgot password?', style: T.bodyStrong.copyWith(color: C.primary)),
                ),
              ),
              SizedBox(height: 8.h),
              AppButton('Sign in', key: const Key('login-submit'), busy: s.busy, onPressed: _submit),
              SizedBox(height: 16.h),
              Row(children: [
                const Expanded(child: Divider(color: C.panelBorder)),
                Padding(padding: EdgeInsets.symmetric(horizontal: 12.w), child: Text('or', style: T.small)),
                const Expanded(child: Divider(color: C.panelBorder)),
              ]),
              SizedBox(height: 16.h),
              AppButton(
                'Continue with Google',
                key: const Key('google_sign_in'),
                kind: BtnKind.outline,
                icon: Icons.g_mobiledata_rounded,
                onPressed: s.busy ? null : _google,
              ),
              SizedBox(height: 8.h),
              Text('Use the Google account of the email your school registered.', style: T.small, textAlign: TextAlign.center),
            ]),
          ),
        ),
      );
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
        InstitutionStatus.loading => Padding(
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
        InstitutionStatus.error => _Note(
            key: const Key('school-error'),
            state.error ?? 'Could not load the list of schools.',
            action: TextButton(onPressed: onRetry, child: Text('Retry', style: T.bodyStrong.copyWith(color: C.primary))),
          ),
        InstitutionStatus.loaded => _Note(
            key: const Key('school-empty'),
            'No schools have joined yet. Ask your school admin for help.',
            action: TextButton(onPressed: onRetry, child: Text('Refresh', style: T.bodyStrong.copyWith(color: C.primary))),
          ),
      };
    }
    final list = state.suggestions;
    if (list.isEmpty) {
      return _Note(key: const Key('school-no-match'), 'No school matches "$typed". Try another part of the name or the city.');
    }
    return Container(
      key: const Key('school-suggestions'),
      decoration: BoxDecoration(color: C.bg, borderRadius: BorderRadius.circular(R.lg), border: Border.all(color: C.border)),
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
                      if (school.subtitle.isNotEmpty) Text(school.subtitle, maxLines: 1, overflow: TextOverflow.ellipsis, style: T.small),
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
        child: Row(children: [Expanded(child: Text(text, style: T.small)), ?action]),
      );
}

/// The picked school with a "Change" link back to the search box (disabled while signing in).
class _ChosenSchool extends StatelessWidget {
  const _ChosenSchool(this.school, {required this.onChange});
  final Institution school;
  final VoidCallback? onChange;

  @override
  Widget build(BuildContext context) => Container(
        key: const Key('login-school'),
        padding: EdgeInsets.fromLTRB(12.w, 12.h, 4.w, 12.h),
        decoration: BoxDecoration(color: C.panel, borderRadius: BorderRadius.circular(R.lg), border: Border.all(color: C.panelBorder)),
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
