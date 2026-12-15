/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Set by Amplify deployments / `local run`; inlined via vite.config.ts define. */
  readonly AMPLIFY_BACKEND_URL?: string;
  readonly AMPLIFY_BACKEND_PUBLISHABLE_KEY?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
