import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthCard } from '../components/AuthCard';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { usePlayer } from '../features/player/usePlayer';
import { SECURITY_QUESTIONS } from '../features/player/securityQuestions';
import {
  DISPLAY_NAME_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  SECURITY_ANSWER_MAX_LENGTH,
} from '../features/player/validation';
import { isSupabaseConfigured } from '../services/supabase/client';

export function SignupPage() {
  const { player, signUp, error, clearError } = usePlayer();
  const [form, setForm] = useState({
    username: '',
    displayName: '',
    email: '',
    password: '',
    confirmPassword: '',
    securityQuestionId: '',
    securityAnswer: '',
  });
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();

  if (player) return <Navigate to="/play" replace />;

  function update(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    if (fieldError) setFieldError(null);
    if (error) clearError();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (form.password !== form.confirmPassword) {
      setFieldError('Both passwords must match.');
      return;
    }
    setFieldError(null);
    setIsSubmitting(true);
    try {
      await signUp({
        username: form.username,
        displayName: form.displayName,
        email: form.email,
        password: form.password,
        securityQuestionId: Number(form.securityQuestionId),
        securityAnswer: form.securityAnswer,
      });
      navigate('/play', { replace: true });
    } catch {
      // The provider stores the message for the alert below.
    } finally {
      setIsSubmitting(false);
    }
  }

  const disabled = isSubmitting || !isSupabaseConfigured;

  return (
    <AuthCard
      titleId="signup-title"
      eyebrow="New account"
      title="Sign up"
      lede="Each email can be used once. If you forget your password, you can reset it with your security question."
    >
      {!isSupabaseConfigured ? (
        <div className="mb-6">
          <Alert tone="warning">Online play is not available right now. Please try again shortly.</Alert>
        </div>
      ) : null}
      {error || fieldError ? (
        <div className="mb-6">
          <Alert tone="error">{fieldError ?? error}</Alert>
        </div>
      ) : null}

      <form noValidate onSubmit={handleSubmit} className="space-y-5">
        <Input
          label="Username"
          name="username"
          value={form.username}
          onChange={(event) => update('username', event.target.value)}
          helperText="3 to 20 characters: letters, numbers, underscore. It cannot be changed later."
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          disabled={disabled}
          required
        />
        <Input
          label="Display name"
          name="displayName"
          value={form.displayName}
          onChange={(event) => update('displayName', event.target.value)}
          helperText={`This name shows in games. ${DISPLAY_NAME_MAX_LENGTH} characters max.`}
          autoComplete="nickname"
          disabled={disabled}
          required
        />
        <Input
          label="Email"
          name="email"
          type="email"
          value={form.email}
          onChange={(event) => update('email', event.target.value)}
          helperText="No verification is required. One account per email."
          autoComplete="email"
          disabled={disabled}
          required
        />
        <Input
          label="Password"
          name="password"
          type="password"
          value={form.password}
          onChange={(event) => update('password', event.target.value)}
          helperText={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          autoComplete="new-password"
          disabled={disabled}
          required
        />
        <Input
          label="Re-enter password"
          name="confirmPassword"
          type="password"
          value={form.confirmPassword}
          onChange={(event) => update('confirmPassword', event.target.value)}
          autoComplete="new-password"
          disabled={disabled}
          required
        />
        <div className="w-full">
          <label htmlFor="securityQuestionId" className="mb-2 block text-sm font-semibold text-[var(--color-bp-text)]">
            Security question
          </label>
          <select
            id="securityQuestionId"
            name="securityQuestionId"
            className="bp-input"
            value={form.securityQuestionId}
            onChange={(event) => update('securityQuestionId', event.target.value)}
            disabled={disabled}
            required
          >
            <option value="" disabled>
              Choose a question
            </option>
            {SECURITY_QUESTIONS.map((question) => (
              <option key={question.id} value={question.id}>
                {question.text}
              </option>
            ))}
          </select>
          <p className="mt-2 text-sm text-[var(--color-bp-subtle)]">
            If you forget your password, you will choose this same question again.
          </p>
        </div>        <Input
          label="Security answer"
          name="securityAnswer"
          value={form.securityAnswer}
          onChange={(event) => update('securityAnswer', event.target.value)}
          helperText={`Type your answer. Capital letters and extra spaces are ignored. ${SECURITY_ANSWER_MAX_LENGTH} characters max.`}
          autoComplete="off"
          disabled={disabled}
          required
        />
        <Button
          type="submit"
          isLoading={isSubmitting}
          loadingLabel="Creating account…"
          disabled={!isSupabaseConfigured}
          className="w-full"
        >
          Create account
        </Button>
      </form>

      <p className="mt-6 text-center text-sm">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold underline">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}
