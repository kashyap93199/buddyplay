import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert } from '../components/Alert';
import { AuthCard } from '../components/AuthCard';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { usePlayer } from '../features/player/usePlayer';
import { isSupabaseConfigured } from '../services/supabase/client';

type LocationState = { from?: string } | null;

export function LoginPage() {
  const { player, logIn, error, clearError } = usePlayer();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as LocationState)?.from ?? '/play';

  if (player) return <Navigate to={from} replace />;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    try {
      await logIn(username, password);
      navigate(from, { replace: true });
    } catch {
      // The provider stores the message for the alert below.
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <AuthCard
      titleId="login-title"
      eyebrow="Welcome back"
      title="Log in"
      lede="Log in with your username and password."
    >
      {!isSupabaseConfigured ? (
        <div className="mb-6">
          <Alert tone="warning">Online play is not available right now. Please try again shortly.</Alert>
        </div>
      ) : null}
      {error ? (
        <div className="mb-6">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <form
        noValidate
        onSubmit={handleSubmit}
        className="space-y-5"
        onChange={() => {
          if (error) clearError();
        }}
      >
        <Input
          label="Username"
          name="username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          disabled={isSubmitting || !isSupabaseConfigured}
          required
        />
        <Input
          label="Password"
          name="password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
          disabled={isSubmitting || !isSupabaseConfigured}
          required
        />
        <Button
          type="submit"
          isLoading={isSubmitting}
          loadingLabel="Logging in…"
          disabled={!isSupabaseConfigured}
          className="w-full"
        >
          Login
        </Button>
      </form>

      <div className="mt-6 flex flex-col gap-3 text-center text-sm">
        <Link to="/reset" className="font-semibold underline">
          Forgot password?
        </Link>
        <p>
          Need an account?{' '}
          <Link to="/signup" className="font-semibold underline">
            Sign up
          </Link>
        </p>
      </div>
    </AuthCard>
  );
}
