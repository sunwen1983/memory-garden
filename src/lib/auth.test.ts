import { describe, expect, it, vi } from 'vitest';
import { AmplifyAuthService, type AmplifyAuthClient } from './auth';

function createFakeAuthClient(overrides: Partial<AmplifyAuthClient> = {}): AmplifyAuthClient {
  return {
    signIn: {
      email: vi.fn(async () => ({
        data: { user: null, session: null },
        error: null,
      })),
    },
    signUp: {
      email: vi.fn(async () => ({
        data: { user: null, session: null },
        error: null,
      })),
    },
    signOut: vi.fn(async () => ({ error: null })),
    getSession: vi.fn(async () => ({
      data: { session: null },
      error: null,
    })),
    ...overrides,
  };
}

describe('AmplifyAuthService', () => {
  it('reads current session via getUser(), returning null when signed out, user when signed in, and throwing on error', async () => {
    const signedOut = createFakeAuthClient();
    expect(await new AmplifyAuthService(signedOut).getUser()).toBeNull();

    const signedIn = createFakeAuthClient({
      getSession: vi.fn(async () => ({
        data: {
          session: {
            user: { id: 'user-1', email: 'lin@example.com', name: 'Lin' },
          },
        },
        error: null,
      })),
    });
    expect(await new AmplifyAuthService(signedIn).getUser()).toEqual({
      id: 'user-1',
      email: 'lin@example.com',
      name: 'Lin',
    });

    const errored = createFakeAuthClient({
      getSession: vi.fn(async () => ({
        data: { session: null },
        error: { message: 'auth service unavailable' },
      })),
    });
    await expect(new AmplifyAuthService(errored).getUser()).rejects.toThrow(
      'auth service unavailable',
    );
  });

  it('signs in with email/password and propagates backend auth errors', async () => {
    const emailSpy = vi.fn(async () => ({
      data: {
        user: { id: 'u-9', email: 'maya@example.com', name: 'Maya' },
        session: { user: { id: 'u-9', email: 'maya@example.com', name: 'Maya' } },
      },
      error: null,
    }));
    const okClient = createFakeAuthClient({ signIn: { email: emailSpy } });
    const user = await new AmplifyAuthService(okClient).signIn('  maya@example.com  ', 'secret123');

    expect(emailSpy).toHaveBeenCalledWith({ email: 'maya@example.com', password: 'secret123' });
    expect(user).toEqual({ id: 'u-9', email: 'maya@example.com', name: 'Maya' });

    const failClient = createFakeAuthClient({
      signIn: {
        email: vi.fn(async () => ({
          data: { user: null, session: null },
          error: { message: 'Invalid email or password' },
        })),
      },
    });
    await expect(
      new AmplifyAuthService(failClient).signIn('maya@example.com', 'wrong'),
    ).rejects.toThrow('Invalid email or password');
  });

  it('signs up with email/password/optional name and propagates backend auth errors', async () => {
    const emailSpy = vi.fn(async () => ({
      data: {
        user: { id: 'u-12', email: 'lin@example.com', name: 'Lin' },
        session: { user: { id: 'u-12', email: 'lin@example.com', name: 'Lin' } },
      },
      error: null,
    }));
    const okClient = createFakeAuthClient({ signUp: { email: emailSpy } });
    const service = new AmplifyAuthService(okClient);

    const user = await service.signUp('  lin@example.com ', 'gardenPass99', '  Lin  ');
    expect(emailSpy).toHaveBeenCalledWith({
      email: 'lin@example.com',
      password: 'gardenPass99',
      name: 'Lin',
    });
    expect(user).toEqual({ id: 'u-12', email: 'lin@example.com', name: 'Lin' });

    await service.signUp('lin@example.com', 'gardenPass99', '   ');
    expect(emailSpy).toHaveBeenLastCalledWith({
      email: 'lin@example.com',
      password: 'gardenPass99',
      name: undefined,
    });

    const failClient = createFakeAuthClient({
      signUp: {
        email: vi.fn(async () => ({
          data: { user: null, session: null },
          error: { message: 'User already exists' },
        })),
      },
    });
    await expect(
      new AmplifyAuthService(failClient).signUp('lin@example.com', 'gardenPass99'),
    ).rejects.toThrow('User already exists');
  });

  it('signs out and propagates backend sign-out errors', async () => {
    const signOutSpy = vi.fn(async () => ({ error: null }));
    const okClient = createFakeAuthClient({ signOut: signOutSpy });
    await expect(new AmplifyAuthService(okClient).signOut()).resolves.toBeUndefined();
    expect(signOutSpy).toHaveBeenCalledTimes(1);

    const failClient = createFakeAuthClient({
      signOut: vi.fn(async () => ({ error: { message: 'Session already revoked' } })),
    });
    await expect(new AmplifyAuthService(failClient).signOut()).rejects.toThrow(
      'Session already revoked',
    );
  });

  it('subscribes to $store updates for auth-state changes and returns an unsubscribe handle', () => {
    let emit: ((state: Parameters<NonNullable<AmplifyAuthClient['$store']>['subscribe']>[0] extends (s: infer S) => void ? S : never) => void) | null = null;
    const unsubscribeSpy = vi.fn();
    const client = createFakeAuthClient({
      $store: {
        subscribe: vi.fn((listener) => {
          emit = listener;
          return unsubscribeSpy;
        }),
      },
    });

    const received: Array<{ id: string; email: string; name?: string } | null> = [];
    const unsubscribe = new AmplifyAuthService(client).onAuthStateChange((user) => {
      received.push(user);
    });

    // Pending initial snapshot is ignored
    emit!({ data: null, isPending: true, error: null });
    expect(received).toEqual([]);

    // Signed-in snapshot emits mapped user
    emit!({
      data: {
        session: { user: { id: 'u-7', email: 'wen@example.com', name: 'Wen' } },
        user: { id: 'u-7', email: 'wen@example.com', name: 'Wen' },
      },
      isPending: false,
      error: null,
    });
    expect(received).toEqual([{ id: 'u-7', email: 'wen@example.com', name: 'Wen' }]);

    // Failed refetch without data does not falsely emit signed-out
    emit!({ data: null, isPending: false, error: { message: 'network offline' } });
    expect(received).toHaveLength(1);

    // Clean signed-out snapshot emits null
    emit!({ data: null, isPending: false, error: null });
    expect(received).toEqual([{ id: 'u-7', email: 'wen@example.com', name: 'Wen' }, null]);

    unsubscribe();
    expect(unsubscribeSpy).toHaveBeenCalledTimes(1);
  });
});
