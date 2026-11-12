/**
 * "maaya proactive" Command Center Module
 * Provides CLI commands to inspect status, enable/disable categories,
 * trigger scans, and inspect explainable notification audit logs.
 */

import type { Pool } from 'pg';
import { colors, glyphs, drawBox, divider } from '../ui/theme.js';
import {
  getProactiveConfig,
  setProactiveEnabled,
  setCategoryEnabled,
  getDefaultMode,
} from '@maaya/config';
import {
  ProactiveEngine,
  ProactiveNotificationRepository,
  NotificationDispatcher,
  CommitmentDetectionRule,
  FinancialReceivableRule,
  TaskBlockerDetectionRule,
  DecisionConflictDetectionRule,
  StudyFlashcardDetectionRule,
  WeeklyDigestRule,
} from '@maaya/monitoring';
import { PermissionEngine } from '@maaya/security';

export function createDefaultEngine(pool: Pool): ProactiveEngine {
  const engine = new ProactiveEngine(pool);
  engine.registerRule(new CommitmentDetectionRule(pool));
  engine.registerRule(new FinancialReceivableRule(pool));
  engine.registerRule(new TaskBlockerDetectionRule(pool));
  engine.registerRule(new DecisionConflictDetectionRule(pool));
  engine.registerRule(new StudyFlashcardDetectionRule(pool));
  engine.registerRule(new WeeklyDigestRule(pool));
  return engine;
}

export async function handleProactiveCommand(
  action: string | undefined,
  targetCategory: string | undefined,
  pool: Pool
): Promise<void> {
  const subAction = action?.toLowerCase() || 'status';

  if (subAction === 'status') {
    await printProactiveStatus(pool);
  } else if (subAction === 'on' || subAction === 'enable') {
    if (!targetCategory || targetCategory === 'all') {
      setProactiveEnabled(true);
      console.log(colors.success(`\n${glyphs.check} Proactive Intelligence globally enabled.`));
      console.log(colors.muted('Run "maaya proactive status" to review active categories and thresholds.\n'));
    } else {
      const modeScope = targetCategory === 'study_flashcards' ? ['study'] : ['work'];
      setCategoryEnabled(targetCategory, true, modeScope as any);
      console.log(colors.success(`\n${glyphs.check} Proactive monitoring category "${targetCategory}" enabled.`));
    }
  } else if (subAction === 'off' || subAction === 'disable') {
    if (!targetCategory || targetCategory === 'all') {
      setProactiveEnabled(false);
      console.log(colors.warning(`\n${glyphs.cross} Proactive Intelligence globally disabled.`));
    } else {
      setCategoryEnabled(targetCategory, false);
      console.log(colors.warning(`\n${glyphs.cross} Monitoring category "${targetCategory}" disabled.\n`));
    }
  } else if (subAction === 'scan') {
    console.log(colors.cyan(`\n${glyphs.bullet} Running proactive intelligence scan...`));
    const engine = createDefaultEngine(pool);
    const permEngine = new PermissionEngine();
    const mode = getDefaultMode();

    const summary = await engine.evaluateAll({
      mode,
      permissionEngine: permEngine,
    });

    console.log(`Evaluated ${summary.rulesEvaluated} rules.`);
    console.log(`Generated ${summary.candidatesGenerated} candidate notification(s).`);
    console.log(`Suppressed by rate limit/cooldown: ${summary.filteredByRateLimit + summary.filteredByCooldown}`);
    console.log(`Persisted new alerts: ${summary.persistedCount}\n`);

    if (summary.notifications.length > 0) {
      const dispatcher = new NotificationDispatcher(engine.getRepository());
      console.log(dispatcher.formatForCli(summary.notifications));
    } else {
      console.log(colors.muted('No new proactive alerts to report.\n'));
    }
  } else if (subAction === 'log') {
    const repo = new ProactiveNotificationRepository(pool);
    if (targetCategory) {
      // Inspect specific provenance
      const record = await repo.inspectProvenance(targetCategory);
      if (!record) {
        console.log(colors.danger(`\nNotification with ID "${targetCategory}" not found.\n`));
        return;
      }
      console.log(`\n${colors.bold('NOTIFICATION PROVENANCE & AUDIT TRAIL')}`);
      console.log(divider(60));
      console.log(`ID:           ${record.notificationId}`);
      console.log(`Rule:         ${record.ruleId}`);
      console.log(`Category:     ${record.category}`);
      const ev = record.evidence as any;
      console.log(`Evidence:     ${ev?.type || 'unknown'} (ID: ${ev?.id || 'unknown'})`);
      console.log(`Title:        ${record.title}`);
      console.log(`Message:      ${record.message}`);
      console.log(`Active Mode:  ${record.activeMode}`);
      console.log(`Priority:     ${record.priority}`);
      console.log(`Delivered:    ${record.delivered} (Channel: ${record.deliveryChannel || 'pending'})`);
      console.log(`Timestamp:    ${record.createdAt}\n`);
    } else {
      const logs = await repo.getNotifications({ limit: 10 });
      console.log(`\n${colors.bold('RECENT PROACTIVE NOTIFICATIONS')}`);
      console.log(divider(60));
      if (logs.length === 0) {
        console.log(colors.muted('No proactive notifications recorded.\n'));
        return;
      }
      for (const l of logs) {
        const delTag = l.delivered ? colors.success('[DELIVERED]') : colors.warning('[PENDING]');
        console.log(`${delTag} ${colors.bold(l.title)} (ID: ${l.id})`);
        console.log(`   ${colors.muted(`Evidence: ${l.evidenceType}:${l.evidenceId} | Mode: ${l.activeMode} | Rule: ${l.ruleId}`)}`);
        console.log(`   ${l.message}\n`);
      }
    }
  } else {
    console.log(colors.warning(`Unknown proactive action "${action}". Available: status, on, off, enable, disable, scan, log`));
  }
}

async function printProactiveStatus(pool: Pool): Promise<void> {
  const config = getProactiveConfig();
  const repo = new ProactiveNotificationRepository(pool);
  const pending = await repo.getUndeliveredNotifications();

  const lines = [
    `${colors.bold('PROACTIVE INTELLIGENCE CONFIGURATION')}`,
    divider(56),
    `Global Status:       ${config.enabled ? colors.success('ACTIVE (Enabled)') : colors.muted('OFF (Opt-in required)')}`,
    `Rate Limit:          ${colors.highlight(config.rateLimitPerHour + ' notifications / hour')}`,
    `Entity Cooldown:     ${colors.highlight(config.cooldownMinutes + ' minutes')}`,
    `Quiet Hours:         ${config.quietHours.enabled ? colors.cyan(`${config.quietHours.start} - ${config.quietHours.end}`) : colors.muted('Disabled')}`,
    `Weekly Digest:       ${config.weeklyDigest.enabled ? colors.success('Enabled (Sunday 6pm)') : colors.muted('Disabled (Opt-in)')}`,
    `Pending Alerts:      ${pending.length > 0 ? colors.warning(String(pending.length)) : colors.muted('0')}`,
    '',
    `${colors.bold('MONITORING CATEGORIES')}`,
    divider(56),
  ];

  for (const [catName, catCfg] of Object.entries(config.categories)) {
    const statusStr = catCfg.enabled
      ? colors.success('ON')
      : colors.muted('OFF');
    const modesStr = colors.muted(`[modes: ${catCfg.modeScope.join(', ')}]`);
    lines.push(`  ${glyphs.bullet} ${colors.highlight(catName.padEnd(18))} ${statusStr} ${modesStr}`);
  }

  lines.push('');
  lines.push(colors.dim('Commands: "maaya proactive on|off", "maaya proactive scan", "maaya proactive log"'));

  console.log('\n' + drawBox(lines, { width: 62, borderColor: colors.cyan }) + '\n');
}
