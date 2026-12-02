import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:parent_app/config/routes/routes.dart';
import 'package:parent_app/di/demo_data.dart';
import 'package:parent_app/di/injection.dart';
import 'package:parent_app/modules/auth/bloc/auth_bloc.dart';
import 'package:parent_app/modules/auth/repositories/auth_repository_interface.dart';
import 'package:parent_app/modules/auth/repositories/mock_auth_repository.dart';
import 'package:parent_app/utils/mixins/validation_mixins.dart';
import 'helpers/pump_app.dart';

/// Field validation of the sign-in and password reset forms, driven on the real screens
/// (mock backend). Every check asserts the exact message the guardian sees.

class _V with ValidationMixin {}

/// The [TextFormField] inside the widget with [key] (AppTextField wraps one).
Finder _in(Key key) => find.descendant(of: find.byKey(key), matching: find.byType(TextFormField));

Future<void> _type(WidgetTester t, Finder f, String text) async {
  await t.ensureVisible(f);
  await t.enterText(f, text);
  await t.pump();
}

Future<void> _tap(WidgetTester t, Finder f) async {
  await t.ensureVisible(f);
  await t.pumpAndSettle();
  await t.tap(f);
  await t.pumpAndSettle();
}

String _value(WidgetTester t, Finder field) => t.widget<TextFormField>(field).controller!.text;

void main() {
  group('validators (shared rules)', () {
    test('email: required, format, domain labels, trimmed', () {
      final v = _V();
      expect(v.validateEmail(null), 'Email is required');
      expect(v.validateEmail('   '), 'Email is required');
      for (final bad in ['rajesh', 'rajesh@', '@example.com', 'rajesh@example', 'raj esh@example.com', 'a@@b.com', 'a@b..com', 'a@.com', 'a@b.com.']) {
        expect(v.validateEmail(bad), 'Enter a valid email address', reason: bad);
      }
      for (final ok in ['a@b.co', ' rajesh.sharma@example.com ', 'first.last+tag@school.edu.in']) {
        expect(v.validateEmail(ok), isNull, reason: ok);
      }
    });

    test('required: blank and whitespace are missing', () {
      final v = _V();
      expect(v.validateRequired('', 'Password'), 'Password is required');
      expect(v.validateRequired('  ', 'Password'), 'Password is required');
      expect(v.validateRequired('x', 'Password'), isNull);
    });
  });

  group('Sign in: email and password', () {
    testWidgets('empty, invalid formats, password required, wrong password, valid (trimmed)', (t) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(t, location: RoutePaths.login);
      final email = _in(const Key('login-email')), password = _in(const Key('login-password'));
      final submit = find.byKey(const Key('login-submit'));

      await _tap(t, submit);
      expect(find.text('Email is required'), findsOneWidget);
      expect(find.text('Password is required'), findsOneWidget);

      for (final bad in ['rajesh', 'rajesh@example', 'rajesh@@example.com', 'raj esh@example.com', 'rajesh@example..com']) {
        await _type(t, email, bad);
        await _tap(t, submit);
        expect(find.text('Enter a valid email address'), findsOneWidget, reason: bad);
      }

      await _type(t, email, DemoData.demoEmail);
      await _tap(t, submit);
      expect(find.text('Enter a valid email address'), findsNothing);
      expect(find.text('Password is required'), findsOneWidget);

      await _type(t, password, 'wrong');
      await _tap(t, submit);
      expect(find.text('Password is required'), findsNothing);
      expect(find.text('Incorrect email or password.'), findsOneWidget);
      expect(_value(t, password), 'wrong'); // kept for a correction

      await _type(t, email, '  ${DemoData.demoEmail.toUpperCase()}  ');
      await _type(t, password, DemoData.demoPassword);
      await _tap(t, submit);
      expect(getIt<AuthBloc>().state.isAuthenticated, isTrue);
      expect(find.text('Who are you checking on today?'), findsOneWidget);
    });
  });

  group('Forgot password', () {
    testWidgets('needs a valid email first, then confirms the reset email', (t) async {
      await setUpTestApp(school: demoSchool);
      await pumpApp(t, location: RoutePaths.login);
      final forgot = find.byKey(const Key('login-forgot'));

      await _tap(t, forgot);
      expect(find.textContaining('Type your email above first'), findsOneWidget);
      expect(find.byKey(const Key('login-reset-sent')), findsNothing);

      await _type(t, _in(const Key('login-email')), 'rajesh@');
      await _tap(t, forgot);
      expect(find.byKey(const Key('login-reset-sent')), findsNothing);

      await _type(t, _in(const Key('login-email')), ' ${DemoData.demoEmail} ');
      await _tap(t, forgot);
      expect(find.byKey(const Key('login-reset-sent')), findsOneWidget);
      expect(find.textContaining('We sent a password reset link to ${DemoData.demoEmail}'), findsOneWidget);
      expect((getIt<IAuthRepository>() as MockAuthRepository).resetEmails, [DemoData.demoEmail]);
      expect(getIt<AuthBloc>().state.isAuthenticated, isFalse);
    });
  });
}
