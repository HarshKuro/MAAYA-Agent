import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';
import { FinanceRepository } from '@maaya/business';
import { PermissionEngine } from '@maaya/security';

export class FinancialReceivableRule implements BaseDetectionRule {
  readonly id = 'financial_receivables_rule';
  readonly name = 'Financial Receivables Monitor';
  readonly category: ProactiveCategory = 'financials';
  readonly defaultPriority: ProactivePriority = 'high';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['work'];

  private pool: pg.Pool;
  private financeRepo: FinanceRepository;

  constructor(pool: pg.Pool, financeRepo?: FinanceRepository) {
    this.pool = pool;
    this.financeRepo = financeRepo ?? new FinanceRepository(pool);
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const notifications: NewProactiveNotification[] = [];

    // 1. Strict Mode Isolation (Financials only in work mode)
    if (context.mode !== 'work') {
      return { triggered: false, notifications: [] };
    }

    // 2. Permission Engine Authorization Gate (Phase 7 integration)
    if (context.permissionEngine) {
      const pe = context.permissionEngine as any;
      if (typeof pe.evaluate === 'function') {
        const evaluation = pe.evaluate({
          toolName: 'business.finance.scan',
          permissionClasses: ['FINANCIAL'],
          riskLevel: 'medium',
          activeMode: context.mode,
        });

        if (!evaluation.allowed || evaluation.policyAction === 'DENIED') {
          return { triggered: false, notifications: [] };
        }
      }
    }

    const now = context.now ?? new Date();
    const minOverdueDays = Number(context.thresholds?.overdueDays ?? 30);
    const minAmount = Number(context.thresholds?.minAmount ?? 50000);

    const overdueList = await this.financeRepo.getOverdueReceivables(now);

    for (const r of overdueList) {
      const msDiff = now.getTime() - r.dueDate.getTime();
      const daysOverdue = Math.max(1, Math.floor(msDiff / (1000 * 60 * 60 * 24)));

      // Check configured thresholds
      if (daysOverdue >= minOverdueDays || r.amount >= minAmount) {
        const priority: ProactivePriority =
          r.amount >= 100000 || daysOverdue >= 60 ? 'urgent' : 'high';

        notifications.push({
          ruleId: this.id,
          category: this.category,
          evidenceType: 'receivable',
          evidenceId: r.id,
          title: `Overdue Receivable: ${r.title}`,
          message: `Client receivable "${r.title}" for ${r.amount} ${r.currency} (ID: ${r.id}) is ${daysOverdue} days overdue, having passed its due date on ${r.dueDate.toISOString().slice(0, 10)}.`,
          activeMode: context.mode,
          priority,
        });
      }
    }

    return {
      triggered: notifications.length > 0,
      notifications,
    };
  }
}
