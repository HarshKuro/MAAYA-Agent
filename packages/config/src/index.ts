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
  proactive?: Partial<ProactivePreferences>;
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

export interface ProactiveCategoryConfig {
  enabled: boolean;
  modeScope: ('work' | 'personal' | 'study')[];
  thresholds?: Record<string, number | string | boolean>;
}

export interface ProactivePreferences {
  enabled: boolean;
  categories: Record<string, ProactiveCategoryConfig>;
  rateLimitPerHour: number;
  cooldownMinutes: number;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
  };
  weeklyDigest: {
    enabled: boolean;
    dayOfWeek: number;
    hour: number;
  };
}

export const DEFAULT_PROACTIVE_PREFERENCES: ProactivePreferences = {
  enabled: false, // Strictly OFF by default
  categories: {
    commitments: {
      enabled: true,
      modeScope: ['work'],
      thresholds: { warningHours: 24 },
    },
    financials: {
      enabled: true,
      modeScope: ['work'],
      thresholds: { overdueDays: 30, minAmount: 50000 },
    },
    tasks: {
      enabled: true,
      modeScope: ['work'],
      thresholds: { stalledProjectDays: 14 },
    },
    decisions: {
      enabled: true,
      modeScope: ['work'],
      thresholds: { similarityThreshold: 0.75 },
    },
    study_flashcards: {
      enabled: false, // OPT-IN for study mode
      modeScope: ['study'],
      thresholds: { maxCards: 10 },
    },
    weekly_digest: {
      enabled: false, // OPT-IN
      modeScope: ['work'],
      thresholds: {},
    },
  },
  rateLimitPerHour: 3,
  cooldownMinutes: 1440, // 24 hours
  quietHours: {
    enabled: true,
    start: '22:00',
    end: '08:00',
  },
  weeklyDigest: {
    enabled: false, // OFF by default
    dayOfWeek: 0,   // Sunday
    hour: 18,       // 6:00 PM
  },
};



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

/**
 * Retrieves the complete proactive intelligence configuration.
 */
export function getProactiveConfig(): ProactivePreferences {
  const cfg = getUserConfig();
  const userProactive = cfg.proactive || {};
  return {
    enabled: process.env.MAAYA_PROACTIVE_ENABLED !== undefined
      ? process.env.MAAYA_PROACTIVE_ENABLED === 'true'
      : (userProactive.enabled ?? DEFAULT_PROACTIVE_PREFERENCES.enabled),
    categories: {
      ...DEFAULT_PROACTIVE_PREFERENCES.categories,
      ...(userProactive.categories || {}),
    },
    rateLimitPerHour: userProactive.rateLimitPerHour ?? DEFAULT_PROACTIVE_PREFERENCES.rateLimitPerHour,
    cooldownMinutes: userProactive.cooldownMinutes ?? DEFAULT_PROACTIVE_PREFERENCES.cooldownMinutes,
    quietHours: {
      ...DEFAULT_PROACTIVE_PREFERENCES.quietHours,
      ...(userProactive.quietHours || {}),
    },
    weeklyDigest: {
      ...DEFAULT_PROACTIVE_PREFERENCES.weeklyDigest,
      ...(userProactive.weeklyDigest || {}),
    },
  };
}

/**
 * Saves and updates proactive intelligence configuration in ~/.maaya/config.json.
 */
export function saveProactiveConfig(prefs: Partial<ProactivePreferences>): ProactivePreferences {
  const current = getProactiveConfig();
  const updated: ProactivePreferences = {
    ...current,
    ...prefs,
    categories: {
      ...current.categories,
      ...(prefs.categories || {}),
    },
    quietHours: {
      ...current.quietHours,
      ...(prefs.quietHours || {}),
    },
    weeklyDigest: {
      ...current.weeklyDigest,
      ...(prefs.weeklyDigest || {}),
    },
  };
  saveUserConfig({ proactive: updated });
  return updated;
}

/**
 * Checks if proactive intelligence is globally enabled.
 */
export function isProactiveEnabled(): boolean {
  return getProactiveConfig().enabled;
}

/**
 * Globally enables or disables proactive intelligence.
 */
export function setProactiveEnabled(enabled: boolean): boolean {
  saveProactiveConfig({ enabled });
  return enabled;
}

/**
 * Checks whether a specific monitoring category is enabled for a given mode.
 */
export function isCategoryEnabledForMode(category: string, mode: 'work' | 'personal' | 'study'): boolean {
  const config = getProactiveConfig();
  if (!config.enabled) return false;
  const cat = config.categories[category];
  if (!cat || !cat.enabled) return false;
  return cat.modeScope.includes(mode);
}

/**
 * Configures category enablement, mode scope, and threshold settings.
 */
export function setCategoryEnabled(
  category: string,
  enabled: boolean,
  modeScope?: ('work' | 'personal' | 'study')[],
  thresholds?: Record<string, number | string | boolean>
): void {
  const config = getProactiveConfig();
  const existing = config.categories[category] || {
    enabled: false,
    modeScope: ['work'],
    thresholds: {},
  };
  const updatedCat: ProactiveCategoryConfig = {
    enabled,
    modeScope: modeScope ?? existing.modeScope,
    thresholds: thresholds ? { ...(existing.thresholds || {}), ...thresholds } : existing.thresholds,
  };
  config.categories[category] = updatedCat;
  saveProactiveConfig({ categories: config.categories });
}
