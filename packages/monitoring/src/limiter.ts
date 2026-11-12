import {
  NewProactiveNotification,
  ProactivePriority,
  RateLimitConfig,
} from './types.js';
import { ProactiveNotificationRepository } from './repository.js';

export interface RateLimitDecision {
  allowed: boolean;
  reason?: 'rate_limit_exceeded' | 'cooldown_active' | 'quiet_hours' | 'duplicate_candidate';
  details?: string;
}

export class RateLimiter {
  private repo: ProactiveNotificationRepository;
  private config: RateLimitConfig;

  constructor(repo: ProactiveNotificationRepository, config: RateLimitConfig) {
    this.repo = repo;
    this.config = config;
  }

  /**
   * Evaluates whether a candidate notification is allowed to fire or should be suppressed.
   */
  async evaluate(
    candidate: NewProactiveNotification,
    now: Date = new Date(),
    seenInBatch: Set<string> = new Set()
  ): Promise<RateLimitDecision> {
    const dedupKey = `${candidate.ruleId}:${candidate.evidenceId}`;

    // 1. In-batch deduplication
    if (seenInBatch.has(dedupKey)) {
      return {
        allowed: false,
        reason: 'duplicate_candidate',
        details: `Duplicate candidate for ${dedupKey} in current batch`,
      };
    }

    // 2. Quiet hours check (suppresses non-urgent alerts)
    if (this.isInQuietHours(now) && candidate.priority !== 'urgent') {
      return {
        allowed: false,
        reason: 'quiet_hours',
        details: `Quiet hours active (${this.config.quietHours.start} - ${this.config.quietHours.end})`,
      };
    }

    // 3. Entity Cooldown check
    const lastTrigger = await this.repo.getLastTrigger(candidate.ruleId, candidate.evidenceId);
    if (lastTrigger) {
      const msSinceLast = now.getTime() - lastTrigger.createdAt.getTime();
      const cooldownMs = this.config.cooldownMinutes * 60 * 1000;

      if (msSinceLast < cooldownMs) {
        // Allow bypass if priority escalated from lower to urgent
        const isEscalation =
          candidate.priority === 'urgent' && lastTrigger.priority !== 'urgent';
        if (!isEscalation) {
          const remainingMinutes = Math.ceil((cooldownMs - msSinceLast) / (60 * 1000));
          return {
            allowed: false,
            reason: 'cooldown_active',
            details: `Cooldown active for ${candidate.evidenceType}:${candidate.evidenceId} (${remainingMinutes}m remaining)`,
          };
        }
      }
    }

    // 4. Global Hourly Rate Limit check
    const countLastHour = await this.repo.countNotificationsInWindow(1);
    if (countLastHour >= this.config.maxPerHour && candidate.priority !== 'urgent') {
      return {
        allowed: false,
        reason: 'rate_limit_exceeded',
        details: `Global rate limit reached (${countLastHour}/${this.config.maxPerHour} in last hour)`,
      };
    }

    seenInBatch.add(dedupKey);
    return { allowed: true };
  }

  /**
   * Checks whether the given time falls within the configured quiet hours.
   */
  public isInQuietHours(now: Date = new Date()): boolean {
    if (!this.config.quietHours.enabled) return false;

    const [startH, startM] = this.config.quietHours.start.split(':').map(Number);
    const [endH, endM] = this.config.quietHours.end.split(':').map(Number);

    const currentMinutes = now.getHours() * 60 + now.getMinutes();
    const startMinutes = (startH || 0) * 60 + (startM || 0);
    const endMinutes = (endH || 0) * 60 + (endM || 0);

    if (startMinutes > endMinutes) {
      // Overnight quiet hours (e.g. 22:00 to 08:00)
      return currentMinutes >= startMinutes || currentMinutes < endMinutes;
    } else {
      // Same-day quiet hours (e.g. 13:00 to 14:00)
      return currentMinutes >= startMinutes && currentMinutes < endMinutes;
    }
  }

  public updateConfig(newConfig: Partial<RateLimitConfig>): void {
    this.config = {
      ...this.config,
      ...newConfig,
      quietHours: {
        ...this.config.quietHours,
        ...(newConfig.quietHours || {}),
      },
    };
  }
}

