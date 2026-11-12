import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveNotification,
  ProactiveScanSummary,
} from './types.js';
import { ProactiveNotificationRepository } from './repository.js';
import { RateLimiter } from './limiter.js';
import {
  getProactiveConfig,
  isCategoryEnabledForMode,
  isProactiveEnabled,
} from '@maaya/config';

export class ProactiveEngine {
  private pool: pg.Pool;
  private repo: ProactiveNotificationRepository;
  private limiter: RateLimiter;
  private rules: Map<string, BaseDetectionRule> = new Map();

  constructor(
    pool: pg.Pool,
    repo?: ProactiveNotificationRepository,
    limiter?: RateLimiter
  ) {
    this.pool = pool;
    this.repo = repo ?? new ProactiveNotificationRepository(pool);
    const cfg = getProactiveConfig();
    this.limiter =
      limiter ??
      new RateLimiter(this.repo, {
        maxPerHour: cfg.rateLimitPerHour,
        cooldownMinutes: cfg.cooldownMinutes,
        quietHours: cfg.quietHours,
      });
  }

  /**
   * Registers a detection rule.
   */
  registerRule(rule: BaseDetectionRule): void {
    this.rules.set(rule.id, rule);
  }

  /**
   * Returns all currently registered detection rules.
   */
  getRegisteredRules(): BaseDetectionRule[] {
    return Array.from(this.rules.values());
  }

  /**
   * Returns repository instance.
   */
  getRepository(): ProactiveNotificationRepository {
    return this.repo;
  }

  /**
   * Returns rate limiter instance.
   */
  getRateLimiter(): RateLimiter {
    return this.limiter;
  }

  /**
   * Evaluates all applicable detection rules against the current system snapshot.
   */
  async evaluateAll(options: {
    mode: 'work' | 'personal' | 'study';
    now?: Date;
    permissionEngine?: unknown;
    hybridRetriever?: unknown;
  }): Promise<ProactiveScanSummary> {
    const now = options.now ?? new Date();
    const mode = options.mode;

    const summary: ProactiveScanSummary = {
      scannedAt: now,
      mode,
      rulesEvaluated: 0,
      candidatesGenerated: 0,
      filteredByRateLimit: 0,
      filteredByCooldown: 0,
      filteredByQuietHours: 0,
      persistedCount: 0,
      notifications: [],
    };

    // 1. Check global proactive opt-in gate
    if (!isProactiveEnabled()) {
      return summary;
    }

    const config = getProactiveConfig();
    this.limiter.updateConfig({
      maxPerHour: config.rateLimitPerHour,
      cooldownMinutes: config.cooldownMinutes,
      quietHours: config.quietHours,
    });

    const candidates: NewProactiveNotification[] = [];

    // 2. Filter and evaluate active rules
    for (const rule of this.rules.values()) {
      // Must be enabled for the active mode
      if (!isCategoryEnabledForMode(rule.category, mode)) {
        continue;
      }
      if (!rule.modeScope.includes(mode)) {
        continue;
      }

      summary.rulesEvaluated++;

      const categoryConfig = config.categories[rule.category];
      const context: DetectionContext = {
        mode,
        now,
        thresholds: categoryConfig?.thresholds,
        permissionEngine: options.permissionEngine,
        hybridRetriever: options.hybridRetriever,
      };

      try {
        const result = await rule.evaluate(context);
        if (result.triggered && result.notifications.length > 0) {
          candidates.push(...result.notifications);
        }
      } catch (err) {
        // Safe isolation: a rule failure does not crash the entire monitor
        console.error(`[ProactiveEngine] Error evaluating rule ${rule.id}:`, err);
      }
    }

    summary.candidatesGenerated = candidates.length;

    // 3. Process candidates through RateLimiter
    const seenBatch = new Set<string>();
    const persisted: ProactiveNotification[] = [];

    for (const candidate of candidates) {
      const decision = await this.limiter.evaluate(candidate, now, seenBatch);

      if (!decision.allowed) {
        if (decision.reason === 'rate_limit_exceeded') {
          summary.filteredByRateLimit++;
        } else if (decision.reason === 'cooldown_active' || decision.reason === 'duplicate_candidate') {
          summary.filteredByCooldown++;
        } else if (decision.reason === 'quiet_hours') {
          summary.filteredByQuietHours++;
        }
        continue;
      }

      // Persist allowed notification
      const saved = await this.repo.saveNotification(candidate);
      persisted.push(saved);
    }

    summary.persistedCount = persisted.length;
    summary.notifications = persisted;

    return summary;
  }
}

