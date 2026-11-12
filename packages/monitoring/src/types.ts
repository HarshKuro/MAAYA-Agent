/**
 * Proactive Intelligence Types and Contracts
 */

export type ProactivePriority = 'low' | 'medium' | 'high' | 'urgent';

export type ProactiveCategory =
  | 'commitments'
  | 'financials'
  | 'tasks'
  | 'decisions'
  | 'study_flashcards'
  | 'weekly_digest';

export interface ProactiveEvidence {
  type: string;
  id: string;
  title: string;
  details?: Record<string, unknown>;
}

export interface ProactiveNotification {
  id: string;
  ruleId: string;
  category: ProactiveCategory;
  evidenceType: string;
  evidenceId: string;
  title: string;
  message: string;
  activeMode: 'work' | 'personal' | 'study';
  priority: ProactivePriority;
  delivered: boolean;
  deliveryChannel?: 'cli' | 'voice' | 'digest';
  createdAt: Date;
  deliveredAt?: Date;
  provenance?: {
    reason: string;
    citableId: string;
    detectedAt: Date;
  };
}

export type NewProactiveNotification = Omit<
  ProactiveNotification,
  'id' | 'createdAt' | 'delivered' | 'deliveredAt'
>;

export interface DetectionContext {
  mode: 'work' | 'personal' | 'study';
  now?: Date;
  thresholds?: Record<string, number | string | boolean>;
  permissionEngine?: unknown;
  hybridRetriever?: unknown;
}

export interface ProactiveDetectionResult {
  triggered: boolean;
  notifications: NewProactiveNotification[];
}

export interface BaseDetectionRule {
  readonly id: string;
  readonly name: string;
  readonly category: ProactiveCategory;
  readonly defaultPriority: ProactivePriority;
  readonly modeScope: ('work' | 'personal' | 'study')[];
  evaluate(context: DetectionContext): Promise<ProactiveDetectionResult>;
}

export interface RateLimitConfig {
  maxPerHour: number;
  cooldownMinutes: number;
  quietHours: {
    enabled: boolean;
    start: string;
    end: string;
  };
}

export interface ProactiveScanSummary {
  scannedAt: Date;
  mode: 'work' | 'personal' | 'study';
  rulesEvaluated: number;
  candidatesGenerated: number;
  filteredByRateLimit: number;
  filteredByCooldown: number;
  filteredByQuietHours: number;
  persistedCount: number;
  notifications: ProactiveNotification[];
}

