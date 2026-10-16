/**
 * MAAYA Configuration & Environment Loader
 */
export interface MaayaConfig {
  databaseUrl: string;
  postgresPort: number;
  openRouterApiKey?: string;
  ollamaBaseUrl?: string;
  obsidianVaultPath?: string;
}

export function loadConfig(): Partial<MaayaConfig> {
  return {
    databaseUrl: process.env.DATABASE_URL,
    postgresPort: Number(process.env.POSTGRES_PORT) || 5434,
    openRouterApiKey: process.env.OPENROUTER_API_KEY,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL,
    obsidianVaultPath: process.env.OBSIDIAN_VAULT_PATH,
  };
}
