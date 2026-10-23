import { Pool } from 'pg';
import { getPool } from '@maaya/memory';
import { BusinessOperationalMetrics } from './types.js';
import { ProjectRepository } from './projects.js';
import { CommitmentRepository } from './commitments.js';
import { FinanceRepository } from './finance.js';

export interface ExtendedOperationalMetrics extends BusinessOperationalMetrics {
  openTasks: number;
  [key: string]: any;
}

export class BusinessMetricsProvider {
  private projectRepo: ProjectRepository;
  private commitmentRepo: CommitmentRepository;
  private financeRepo: FinanceRepository;

  constructor(
    private readonly pool: Pool = getPool(),
    projectRepo?: ProjectRepository,
    commitmentRepo?: CommitmentRepository,
    financeRepo?: FinanceRepository
  ) {
    this.projectRepo = projectRepo || new ProjectRepository(pool);
    this.commitmentRepo = commitmentRepo || new CommitmentRepository(pool);
    this.financeRepo = financeRepo || new FinanceRepository(pool);
  }

  /**
   * Computes operational metrics from live business database tables to feed
   * Phase 5's AgentReasoningStage and AssumptionRiskAnalyzer.
   */
  async getOperationalMetrics(referenceDate?: Date): Promise<ExtendedOperationalMetrics> {
    const now = referenceDate || new Date();

    // 1. Active Projects Count
    const activeProjectsRes = await this.pool.query(
      `SELECT COUNT(*) FROM projects WHERE domain = 'work' AND status = 'active'`
    );
    const activeProjects = parseInt(activeProjectsRes.rows[0].count, 10);

    // 2. Overdue Commitments / Follow-ups
    const overdueCommitmentsRes = await this.pool.query(
      `SELECT COUNT(*) FROM commitments WHERE status = 'pending' AND due_at < $1`,
      [now]
    );
    const overdueCommitmentsCount = parseInt(overdueCommitmentsRes.rows[0].count, 10);
    const overdueFollowUps = overdueCommitmentsCount;

    // 3. Receivables Metrics
    const recvRes = await this.pool.query(`
      SELECT
        COUNT(CASE WHEN status IN ('pending', 'overdue') AND due_date < $1 THEN 1 END) AS overdue_count,
        COALESCE(SUM(CASE WHEN status IN ('pending', 'overdue') AND due_date < $1 THEN amount ELSE 0 END), 0) AS overdue_amount,
        COALESCE(SUM(CASE WHEN status = 'pending' THEN amount ELSE 0 END), 0) AS pending_amount,
        COALESCE(SUM(amount), 0) AS total_amount
      FROM receivables
    `, [now]);
    const overdueReceivables = parseInt(recvRes.rows[0].overdue_count, 10);
    const overdueReceivableAmount = parseFloat(recvRes.rows[0].overdue_amount);
    const pendingReceivables = parseFloat(recvRes.rows[0].pending_amount);
    const totalReceivableAmount = parseFloat(recvRes.rows[0].total_amount);

    // 4. Blocking Tasks Count
    const blockingTasks = await this.projectRepo.getBlockingTasks();
    const blockingTasksCount = blockingTasks.length;

    // 5. Open Tasks Count
    const openTasksRes = await this.pool.query(
      `SELECT COUNT(*) FROM tasks WHERE status != 'done'`
    );
    const openTasks = parseInt(openTasksRes.rows[0].count, 10);

    return {
      activeProjects,
      overdueFollowUps,
      overdueReceivables,
      pendingReceivables,
      totalReceivableAmount,
      overdueReceivableAmount,
      blockingTasksCount,
      overdueCommitmentsCount,
      openTasks,
    };
  }

  async getOverdueReceivables(referenceDate?: Date) {
    return this.financeRepo.getOverdueReceivables(referenceDate);
  }

  async getBlockingTasks(projectId?: string) {
    return this.projectRepo.getBlockingTasks(projectId);
  }

  async getOverdueCommitments(referenceDate?: Date) {
    return this.commitmentRepo.getOverdueCommitments(referenceDate);
  }
}
