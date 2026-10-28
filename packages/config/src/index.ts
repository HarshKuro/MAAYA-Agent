import * as fs from 'node:fs';
import * as path from 'node:path';
import * as os from 'node:os';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';



/**
 * Robustly loads MAAYA environment variables from candidate paths:
 * 1. Current working directory .env
 * 2. User home directory ~/.maaya/.env
 * 3. Repository root via realpath traversal
 * 4. Known fallback repository location
 */
export function loadMaayaEnv(): void {
  const candidates: string[] = [];

  // 1. Current working directory
  candidates.push(path.join(process.cwd(), '.env'));

  // 2. Global app data directory (~/.maaya/.env)
  candidates.push(path.join(getAppDataDir(), '.env'));

  // 3. Resolve repo root via realpath
  try {
    const currentModule = fs.realpathSync(fileURLToPath(import.meta.url));
    let dir = path.dirname(currentModule);
    for (let i = 0; i < 6; i++) {
      const candidate = path.join(dir, '.env');
      if (fs.existsSync(candidate) && !candidates.includes(candidate)) {
        candidates.push(candidate);
      }
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {}

  // 4. Default repo location fallback
  candidates.push('C:\\Users\\harsh\\Music\\maaya-system\\maaya-build-kit\\.env');

  for (const envFile of candidates) {
    if (fs.existsSync(envFile)) {
      dotenv.config({ path: envFile });
    }
  }
}

// Execute auto-load
loadMaayaEnv();

/**
 * MAAYA Configuration & Environment Loader
 */
export interface UserPreferences {
  defaultMode?: 'work' | 'personal' | 'study';
  obsidianVaultPath?: string;
  obsidianSyncEnabled?: boolean;
  obsidianExcludedTypes?: string[];
  offlineQueuePath?: string;
  [key: string]: unknown;
}

export interface MaayaConfig {
  databaseUrl: string;
  postgresPort: number;
  openRouterApiKey?: string;
  ollamaBaseUrl?: string;
  obsidianVaultPath?: string;
  defaultMode: 'work' | 'personal' | 'study';
}



/**
 * Resolves the MAAYA application data directory: ~/.maaya
 * Ensures the directory exists.
 */
export function getAppDataDir(): string {
  const dir = process.env.MAAYA_DATA_DIR || path.join(os.homedir(), '.maaya');
  if (!fs.existsSync(dir)) {
    try {
      fs.mkdirSync(dir, { recursive: true });
    } catch {}
  }
  return dir;
}

/**
 * Returns the path to the user config file (~/.maaya/config.json).
 */
export function getUserConfigPath(): string {
  return path.join(getAppDataDir(), 'config.json');
}

/**
 * Reads user preferences from disk.
 */
export function getUserConfig(): UserPreferences {
  const filePath = getUserConfigPath();
  if (!fs.existsSync(filePath)) {
    return {
      defaultMode: 'work',
      obsidianExcludedTypes: ['FINANCIAL'],
    };
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    return JSON.parse(raw);
  } catch {
    return {
      defaultMode: 'work',
      obsidianExcludedTypes: ['FINANCIAL'],
    };
  }
}

/**
 * Saves user preferences to disk (~/.maaya/config.json).
 */
export function saveUserConfig(preferences: Partial<UserPreferences>): UserPreferences {
  const current = getUserConfig();
  const updated: UserPreferences = {
    ...current,
    ...preferences,
  };
  const filePath = getUserConfigPath();
  fs.writeFileSync(filePath, JSON.stringify(updated, null, 2), 'utf8');
  return updated;
}

/**
 * Retrieves the user's default session mode.
 */
export function getDefaultMode(): 'work' | 'personal' | 'study' {
  const envMode = process.env.MAAYA_DEFAULT_MODE as 'work' | 'personal' | 'study' | undefined;
  if (envMode && ['work', 'personal', 'study'].includes(envMode)) {
    return envMode;
  }
  const cfg = getUserConfig();
  return cfg.defaultMode || 'work';
}

/**
 * Sets and persists the user's default session mode.
 */
export function setDefaultMode(mode: 'work' | 'personal' | 'study'): 'work' | 'personal' | 'study' {
  if (!['work', 'personal', 'study'].includes(mode)) {
    throw new Error(`Invalid mode '${mode}'. Available modes are: work, personal, study.`);
  }
  saveUserConfig({ defaultMode: mode });
  return mode;
}

/**
 * Resolves the Obsidian vault path from environment or user config.
 */
export function getObsidianVaultPath(): string | undefined {
  return process.env.OBSIDIAN_VAULT_PATH || getUserConfig().obsidianVaultPath;
}

/**
 * Sets and persists the Obsidian vault path.
 */
export function setObsidianVaultPath(vaultPath: string): string {
  const resolved = path.resolve(vaultPath);
  saveUserConfig({ obsidianVaultPath: resolved });
  return resolved;
}

/**
 * Resolves path to the offline capture inbox queue file.
 */
export function getOfflineQueuePath(): string {
  return getUserConfig().offlineQueuePath || path.join(getAppDataDir(), 'offline_inbox.jsonl');
}

/**
 * Loads system-wide configuration combining env variables and user preferences.
 */
export function loadConfig(): Partial<MaayaConfig> {
  const userCfg = getUserConfig();
  return {
    databaseUrl: process.env.DATABASE_URL,
    postgresPort: Number(process.env.POSTGRES_PORT) || 5434,
    openRouterApiKey: process.env.OPENROUTER_API_KEY,
    ollamaBaseUrl: process.env.OLLAMA_BASE_URL,
    obsidianVaultPath: process.env.OBSIDIAN_VAULT_PATH || userCfg.obsidianVaultPath,
    defaultMode: getDefaultMode(),
  };
}
