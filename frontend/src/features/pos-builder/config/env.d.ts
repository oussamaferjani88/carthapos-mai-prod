/// <reference types="vite/client" />

/**
 * Typed access to the builder's env vars. Augmented globally so
 * `import.meta.env.VITE_POS_BUILDER_V1` is `string | undefined` rather than
 * `any`, which matters because the builder type-checks under `strict: true`.
 */
interface ImportMetaEnv {
  readonly VITE_POS_BUILDER_V1?: string;
}