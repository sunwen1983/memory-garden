import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { AuthService } from '../lib/auth';
import { AuthModal, submitAuthCredentials } from './AuthModal';

function createStubAuthService(): AuthService {
  return {
    getUser: vi.fn(async () => null),
    signIn: vi.fn(async () => ({ id: 'u-1', email: 'lin@example.com' })),
    signUp: vi.fn(async () => ({ id: 'u-1', email: 'lin@example.com' })),
    signOut: vi.fn(async () => {}),
    onAuthStateChange: vi.fn(() => () => {}),
  };
}

describe('AuthModal', () => {
  it('renders nothing when closed, and renders sign-in and sign-up fields with bilingual copy when open', () => {
    const authService = createStubAuthService();

    const closedHtml = renderToStaticMarkup(
      createElement(AuthModal, {
        open: false,
        locale: 'en',
        authService,
        onClose: () => {},
        onAuthenticated: () => {},
      }),
    );
    expect(closedHtml).toBe('');

    const signInHtml = renderToStaticMarkup(
      createElement(AuthModal, {
        open: true,
        locale: 'en',
        initialMode: 'sign-in',
        authService,
        onClose: () => {},
        onAuthenticated: () => {},
      }),
    );
    expect(signInHtml).toContain('Sign in');
    expect(signInHtml).toContain('type="email"');
    expect(signInHtml).toContain('type="password"');
    expect(signInHtml).not.toContain('id="auth-name"');
    expect(signInHtml).toContain('New here? Create an account');

    const signUpHtml = renderToStaticMarkup(
      createElement(AuthModal, {
        open: true,
        locale: 'zh',
        initialMode: 'sign-up',
        authService,
        onClose: () => {},
        onAuthenticated: () => {},
      }),
    );
    expect(signUpHtml).toContain('创建账号');
    expect(signUpHtml).toContain('id="auth-name"');
    expect(signUpHtml).toContain('已有账号？去登录');
  });

  it('routes submitAuthCredentials to signIn or signUp and propagates errors', async () => {
    const authService = createStubAuthService();

    await submitAuthCredentials(
      'sign-in',
      { email: 'lin@example.com', password: 'pw' },
      authService,
    );
    expect(authService.signIn).toHaveBeenCalledWith('lin@example.com', 'pw');

    await submitAuthCredentials(
      'sign-up',
      { email: 'lin@example.com', password: 'pw', name: 'Lin' },
      authService,
    );
    expect(authService.signUp).toHaveBeenCalledWith('lin@example.com', 'pw', 'Lin');

    const failing: AuthService = {
      ...createStubAuthService(),
      signIn: vi.fn(async () => {
        throw new Error('Invalid credentials');
      }),
    };
    await expect(
      submitAuthCredentials('sign-in', { email: 'a@b.com', password: 'bad' }, failing),
    ).rejects.toThrow('Invalid credentials');
  });
});
