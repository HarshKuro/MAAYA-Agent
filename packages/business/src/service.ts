import { Pool } from 'pg';
import { getPool } from '@maaya/memory';
import { ClientRepository } from './clients.js';
import { ProjectRepository } from './projects.js';
import { CommitmentRepository } from './commitments.js';
import { FinanceRepository } from './finance.js';
import { BusinessMetricsProvider } from './metrics.js';
import { NaturalLanguageEntityExtractor } from './extractor.js';
import { StatusHistoryLogger } from './history.js';

export class BusinessDomainAccessError extends Error {
  constructor(public readonly requestedMode: string) {
    super(
      `BusinessDomainAccessError: Business entities strictly belong to the 'work' domain and cannot be accessed from '${requestedMode}' mode.`
    );
    this.name = 'BusinessDomainAccessError';
  }
}

export class BusinessContextService {
  public readonly historyLogger: StatusHistoryLogger;
  public readonly clients: ClientRepository;
  public readonly projects: ProjectRepository;
  public readonly commitments: CommitmentRepository;
  public readonly finance: FinanceRepository;
  public readonly metrics: BusinessMetricsProvider;
  public readonly extractor: NaturalLanguageEntityExtractor;

  constructor(private readonly pool: Pool = getPool()) {
    this.historyLogger = new StatusHistoryLogger(pool);
    this.clients = new ClientRepository(pool, this.historyLogger);
    this.projects = new ProjectRepository(pool, this.historyLogger);
    this.commitments = new CommitmentRepository(pool, this.historyLogger);
    this.finance = new FinanceRepository(pool, this.historyLogger);
    this.metrics = new BusinessMetricsProvider(pool, this.projects, this.commitments, this.finance);
    this.extractor = new NaturalLanguageEntityExtractor();
  }

  /**
   * Asserts that current session mode is 'work'.
   * In 'personal' or 'study' modes, throws BusinessDomainAccessError.
   */
  assertWorkDomain(sessionMode: string): void {
    if (sessionMode !== 'work') {
      throw new BusinessDomainAccessError(sessionMode);
    }
  }

  /**
   * Safe accessor for clients under session mode isolation.
   */
  async getClients(sessionMode: string) {
    this.assertWorkDomain(sessionMode);
    return this.clients.listClients();
  }

  /**
   * Safe accessor for projects under session mode isolation.
   */
  async getProjects(sessionMode: string) {
    this.assertWorkDomain(sessionMode);
    return this.projects.listProjects();
  }

  /**
   * Safe accessor for commitments under session mode isolation.
   */
  async getCommitments(sessionMode: string) {
    this.assertWorkDomain(sessionMode);
    return this.commitments.listCommitments();
  }

  /**
   * Safe accessor for financial summary under session mode isolation.
   */
  async getFinancialSummary(sessionMode: string) {
    this.assertWorkDomain(sessionMode);
    return this.finance.getFinancialSummary();
  }

  /**
   * Safe accessor for operational metrics feeding Phase 5 reasoning.
   */
  async getOperationalMetrics(sessionMode: string) {
    this.assertWorkDomain(sessionMode);
    return this.metrics.getOperationalMetrics();
  }
}
