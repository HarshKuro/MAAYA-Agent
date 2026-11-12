import { ProactiveNotification } from './types.js';
import { ProactiveNotificationRepository } from './repository.js';

export interface DispatchResult {
  deliveredCount: number;
  formattedOutput: string;
  notifications: ProactiveNotification[];
}

export class NotificationDispatcher {
  private repo: ProactiveNotificationRepository;

  constructor(repo: ProactiveNotificationRepository) {
    this.repo = repo;
  }

  /**
   * Retrieves pending undelivered notifications for the specified mode.
   */
  async getPendingAlerts(mode: 'work' | 'personal' | 'study'): Promise<ProactiveNotification[]> {
    return this.repo.getUndeliveredNotifications(mode);
  }

  /**
   * Formats and delivers pending proactive notifications to the chosen channel,
   * marking them as delivered in the database.
   */
  async dispatchToActiveChannel(
    channel: 'cli' | 'voice' | 'digest',
    mode: 'work' | 'personal' | 'study'
  ): Promise<DispatchResult> {
    const pending = await this.repo.getUndeliveredNotifications(mode);
    if (pending.length === 0) {
      return {
        deliveredCount: 0,
        formattedOutput: '',
        notifications: [],
      };
    }

    let formattedOutput = '';
    if (channel === 'voice') {
      formattedOutput = this.formatForVoice(pending);
    } else if (channel === 'digest') {
      formattedOutput = this.formatForDigest(pending);
    } else {
      formattedOutput = this.formatForCli(pending);
    }

    const ids = pending.map((n) => n.id);
    await this.repo.markBatchAsDelivered(ids, channel);

    return {
      deliveredCount: pending.length,
      formattedOutput,
      notifications: pending,
    };
  }

  /**
   * Formats notifications for Terminal CLI presentation.
   * Uses clear clean typography without asterisks or cryptic tables.
   */
  formatForCli(notifications: ProactiveNotification[]): string {
    if (notifications.length === 0) return '';

    const lines: string[] = [];
    lines.push('╭── PROACTIVE ALERTS & SYSTEM INTELLIGENCE ─────────────────────╮');

    for (const n of notifications) {
      const priorityBadge =
        n.priority === 'urgent'
          ? '[URGENT]'
          : n.priority === 'high'
          ? '[HIGH]'
          : '[NOTICE]';

      lines.push(`│ ${priorityBadge} ${n.title}`);
      lines.push(`│   Evidence: ${n.evidenceType} (${n.evidenceId})`);
      lines.push(`│   ${n.message}`);
      lines.push('│ ─────────────────────────────────────────────────────────────│');
    }

    // Remove the last divider and close box
    lines.pop();
    lines.push('╰──────────────────────────────────────────────────────────────╯');
    return lines.join('\n');
  }

  /**
   * Formats notifications for spoken voice delivery (JARVIS-like clean spoken prose).
   * Strictly adheres to no asterisks, no tables, no arrows, and natural conversational cadence.
   */
  formatForVoice(notifications: ProactiveNotification[]): string {
    if (notifications.length === 0) return '';

    const count = notifications.length;
    const header =
      count === 1
        ? 'Here is an important proactive update for your attention.'
        : `Here are ${count} proactive updates for your attention.`;

    const parts: string[] = [header];

    notifications.forEach((n, idx) => {
      const prefix = count > 1 ? `Update ${idx + 1}:` : '';
      // Clean up any remaining asterisks, brackets, or arrows in the message
      const cleanMessage = n.message
        .replace(/\*\*/g, '')
        .replace(/\*/g, '')
        .replace(/->|=>|→/g, 'to')
        .replace(/\[|\]/g, '')
        .trim();

      parts.push(`${prefix} ${cleanMessage}`);
    });

    return parts.join(' ');
  }

  /**
   * Formats notifications for scheduled review digest.
   */
  formatForDigest(notifications: ProactiveNotification[]): string {
    if (notifications.length === 0) return 'No proactive notifications pending.';

    const lines: string[] = [
      `Weekly Proactive Intelligence Digest (${notifications.length} item${notifications.length > 1 ? 's' : ''}):`,
    ];

    notifications.forEach((n, idx) => {
      lines.push(`${idx + 1}. [${n.priority.toUpperCase()}] ${n.title}`);
      lines.push(`   Entity: ${n.evidenceType} (${n.evidenceId})`);
      lines.push(`   ${n.message}`);
    });

    return lines.join('\n');
  }
}

