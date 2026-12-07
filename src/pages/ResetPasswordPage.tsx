import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthCard } from '../components/AuthCard';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { resetPasswordWithAnswer } from '../features/player/playerService';
import { SECURITY_QUESTIONS } from '../features/player/securityQuestions';
import { PASSWORD_MIN_LENGTH } from '../features/player/validation';

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [questionId, setQuestionId] = useState('');
  const [answer, setAnswer] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function handleReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    if (newPassword !== confirmPassword) {
      setMessage('Both passwords must match.');
      return;
    }
    setIsBusy(true);
    try {
      await resetPasswordWithAnswer({
        username,
        questionId: Number(questionId),
        answer,
        newPassword,
      });
      setDone(true);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Something went wrong.');
    } finally {
      setIsBusy(false);
    }
  }

  if (done) {
    return (
      <AuthCard
        titleId="reset-title"
        eyebrow="Done"
        title="New password set"
        lede="Log in with your new password."
      >
        <Button type="button" className="w-full" onClick={() => navigate('/login')}>
          Go to log in
        </Button>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      titleId="reset-title"
      eyebrow="Password reset"
      title="Reset password"
      lede="No email needed. Choose the security question you picked at signup and answer it."
    >
      {message ? (
        <div className="mb-6">
          <Alert tone="error">{message}</Alert>
        </div>
      ) : null}

      <form noValidate onSubmit={handleReset} className="space-y-5">
        <Input
          label="Username"
          name="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete="username"
          disabled={isBusy}
          required
        />
        <div className="w-full">
          <label htmlFor="resetQuestionId" className="mb-2 block text-sm font-semibold text-[var(--color-bp-text)]">
            Security question
          </label>
          <select
            id="resetQuestionId"
            name="questionId"
            className="bp-input"
            value={questionId}
            onChange={(event) => setQuestionId(event.target.value)}
            disabled={isBusy}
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
        </div>
        <Input
          label="Answer"
          name="answer"
          value={answer}
          onChange={(event) => setAnswer(event.target.value)}
          autoComplete="off"
          disabled={isBusy}
          required
        />
        <Input
          label="New password"
          name="newPassword"
          type="password"
          value={newPassword}
          onChange={(event) => setNewPassword(event.target.value)}
          helperText={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          autoComplete="new-password"
          disabled={isBusy}
          required
        />
        <Input
          label="Re-enter new password"
          name="confirmPassword"
          type="password"
          value={confirmPassword}
          onChange={(event) => setConfirmPassword(event.target.value)}
          autoComplete="new-password"
          disabled={isBusy}
          required
        />
        <Button type="submit" isLoading={isBusy} loadingLabel="Saving…" className="w-full">
          Change password
        </Button>
      </form>

      <p className="mt-6 text-center text-sm">
        <Link to="/login" className="font-semibold underline">
          Back to log in
        </Link>
      </p>
    </AuthCard>
  );
}
