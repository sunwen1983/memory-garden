import type { BackendClient } from '@aws-amplifygen3/backend-client-js';

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

export interface AuthService {
  getUser(): Promise<AuthUser | null>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signUp(email: string, password: string, name?: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void;
}

export interface AmplifyAuthUserLike {
  id: string;
  email?: string;
  name?: string;
}

export interface AmplifyAuthSessionLike {
  user: AmplifyAuthUserLike;
}

export interface AmplifySessionStateLike {
  data: {
    session: AmplifyAuthSessionLike;
    user: AmplifyAuthUserLike;
  } | null;
  isPending: boolean;
  error: { message: string } | null;
}

export interface AmplifyAuthMutationResult {
  data: { user: AmplifyAuthUserLike | null; session: AmplifyAuthSessionLike | null };
  error: { message: string } | null;
}

export interface AmplifyAuthClient {
  signIn: {
    email(params: { email: string; password: string }): Promise<AmplifyAuthMutationResult>;
  };
  signUp: {
    email(params: {
      email: string;
      password: string;
      name?: string;
    }): Promise<AmplifyAuthMutationResult>;
  };
  signOut(): Promise<{ error: { message: string } | null }>;
  getSession(): Promise<{
    data: { session: AmplifyAuthSessionLike | null };
    error: { message: string } | null;
  }>;
  $store?: {
    subscribe(listener: (state: AmplifySessionStateLike) => void): () => void;
  };
}

function mapAuthUser(raw: AmplifyAuthUserLike): AuthUser {
  return {
    id: raw.id,
    email: raw.email ?? '',
    name: raw.name || undefined,
  };
}

function unwrapAuthUser(result: AmplifyAuthMutationResult, fallbackMessage: string): AuthUser {
  if (result.error) {
    throw new Error(result.error.message);
  }
  const user = result.data.user ?? result.data.session?.user;
  if (!user) {
    throw new Error(fallbackMessage);
  }
  return mapAuthUser(user);
}

export class AmplifyAuthService implements AuthService {
  constructor(private readonly client: AmplifyAuthClient) {}

  async getUser(): Promise<AuthUser | null> {
    const { data, error } = await this.client.getSession();
    if (error) {
      throw new Error(error.message);
    }
    const user = data.session?.user;
    return user ? mapAuthUser(user) : null;
  }

  async signIn(email: string, password: string): Promise<AuthUser> {
    const result = await this.client.signIn.email({
      email: email.trim(),
      password,
    });
    return unwrapAuthUser(result, 'Sign-in did not return a user');
  }

  async signUp(email: string, password: string, name?: string): Promise<AuthUser> {
    const trimmedName = name?.trim();
    const result = await this.client.signUp.email({
      email: email.trim(),
      password,
      name: trimmedName || undefined,
    });
    return unwrapAuthUser(result, 'Sign-up did not return a user');
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.signOut();
    if (error) {
      throw new Error(error.message);
    }
  }

  onAuthStateChange(listener: (user: AuthUser | null) => void): () => void {
    if (!this.client.$store?.subscribe) {
      return () => {};
    }
    return this.client.$store.subscribe((state) => {
      if (state.isPending) return;
      if (state.data?.user) {
        listener(mapAuthUser(state.data.user));
      } else if (!state.error) {
        listener(null);
      }
    });
  }
}

export function createAmplifyAuthService(client: BackendClient): AuthService {
  return new AmplifyAuthService(client.auth);
}
