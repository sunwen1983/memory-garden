/**
 * Backend configuration seam.
 *
 * Amplify (Gen 3) sets AMPLIFY_BACKEND_URL and AMPLIFY_BACKEND_PUBLISHABLE_KEY
 * for every deployment and for `aws amplifygen3 local run`. Vite inlines them
 * into the browser bundle through the `define` block in vite.config.ts (the
 * pattern the official Vite-based framework docs prescribe). Both values are
 * safe in browser code: the publishable key only works within the row-level
 * security policies in migrations/. Never add a service-role key here.
 *
 * When either value is missing (plain `npm run dev`, offline demo, tests),
 * the app runs fully local-first on the fictional demo garden.
 */
export interface BackendConfig {
  backendUrl: string;
  publishableKey: string;
}

export interface BackendEnv {
  AMPLIFY_BACKEND_URL?: string;
  AMPLIFY_BACKEND_PUBLISHABLE_KEY?: string;
}

export function resolveBackendConfig(env: BackendEnv): BackendConfig | null {
  const backendUrl = env.AMPLIFY_BACKEND_URL?.trim();
  const publishableKey = env.AMPLIFY_BACKEND_PUBLISHABLE_KEY?.trim();
  if (!backendUrl || !publishableKey) {
    return null;
  }
  return { backendUrl, publishableKey };
}

export function backendConfigFromImportMeta(): BackendConfig | null {
  return resolveBackendConfig({
    AMPLIFY_BACKEND_URL: import.meta.env.AMPLIFY_BACKEND_URL,
    AMPLIFY_BACKEND_PUBLISHABLE_KEY: import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY,
  });
}
