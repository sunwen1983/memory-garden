import { useEffect, useState } from 'react';
import type { AuthService, AuthUser } from '../lib/auth';
import { UI_COPY, pickText } from '../lib/i18n';
import type { LocaleMode } from '../types';

export type AuthMode = 'sign-in' | 'sign-up';

export interface AuthModalProps {
  open: boolean;
  locale: LocaleMode;
  initialMode?: AuthMode;
  authService: AuthService;
  onClose: () => void;
  onAuthenticated: (user: AuthUser) => void;
}

export async function submitAuthCredentials(
  mode: AuthMode,
  credentials: { email: string; password: string; name?: string },
  authService: AuthService,
): Promise<AuthUser> {
  if (mode === 'sign-up') {
    return authService.signUp(credentials.email, credentials.password, credentials.name);
  }
  return authService.signIn(credentials.email, credentials.password);
}

export function AuthModal({
  open,
  locale,
  initialMode = 'sign-in',
  authService,
  onClose,
  onAuthenticated,
}: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setErrorMessage(null);
  }, [open, initialMode]);

  if (!open) return null;

  const isSignUp = mode === 'sign-up';
  const heading = isSignUp ? pickText(UI_COPY.signUp, locale) : pickText(UI_COPY.signIn, locale);
  const submitLabel = submitting
    ? isSignUp
      ? pickText(UI_COPY.authSigningUp, locale)
      : pickText(UI_COPY.authSigningIn, locale)
    : heading;

  const canSubmit = !submitting && email.trim().length > 0 && password.length > 0;

  const handleToggleMode = () => {
    setMode((prev) => (prev === 'sign-in' ? 'sign-up' : 'sign-in'));
    setErrorMessage(null);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const user = await submitAuthCredentials(mode, { email, password, name }, authService);
      setPassword('');
      onAuthenticated(user);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : pickText(UI_COPY.authFailed, locale));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="modal-card auth-modal-card">
        <div className="modal-header">
          <h2 id="auth-modal-title">{heading}</h2>
          <button
            type="button"
            className="icon-close"
            onClick={onClose}
            disabled={submitting}
            aria-label={pickText(UI_COPY.close, locale)}
          >
            ×
          </button>
        </div>

        <p className="auth-subtitle">{pickText(UI_COPY.authSubtitle, locale)}</p>

        <form className="plant-form" onSubmit={handleSubmit}>
          {isSignUp && (
            <div className="field">
              <label htmlFor="auth-name">{pickText(UI_COPY.authNameLabel, locale)}</label>
              <input
                id="auth-name"
                type="text"
                autoComplete="name"
                value={name}
                disabled={submitting}
                onChange={(e) => setName(e.target.value)}
                placeholder="Maple Creek"
              />
            </div>
          )}

          <div className="field">
            <label htmlFor="auth-email">{pickText(UI_COPY.authEmailLabel, locale)}</label>
            <input
              id="auth-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              disabled={submitting}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </div>

          <div className="field">
            <label htmlFor="auth-password">{pickText(UI_COPY.authPasswordLabel, locale)}</label>
            <input
              id="auth-password"
              type="password"
              required
              autoComplete={isSignUp ? 'new-password' : 'current-password'}
              value={password}
              disabled={submitting}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
            />
          </div>

          {errorMessage && (
            <p className="helper-error" role="alert">
              {errorMessage}
            </p>
          )}

          <div className="auth-modal-footer">
            <button
              type="button"
              className="auth-switch-btn"
              disabled={submitting}
              onClick={handleToggleMode}
            >
              {isSignUp
                ? pickText(UI_COPY.authSwitchToSignIn, locale)
                : pickText(UI_COPY.authSwitchToSignUp, locale)}
            </button>

            <div className="modal-actions">
              <button type="button" className="ghost-btn" onClick={onClose} disabled={submitting}>
                {pickText(UI_COPY.cancel, locale)}
              </button>
              <button type="submit" className="primary-btn" disabled={!canSubmit}>
                {submitLabel}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
