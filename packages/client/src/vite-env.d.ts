/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** HTTP base URL of the durok server, e.g. https://durok-server.example.workers.dev */
  readonly VITE_SERVER_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
