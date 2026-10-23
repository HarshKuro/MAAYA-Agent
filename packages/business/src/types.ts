/**
 * MAAYA Business Operating System - Domain Contracts (Phase 6)
 * All business entities belong strictly to the 'work' domain.
 */

export type ClientStatus = 'active' | 'prospect' | 'archived';
export type ProjectStatus = 'planning' | 'active' | 'paused' | 'completed' | 'cancelled';
export type MilestoneStatus = 'pending' | 'in_progress' | 'completed';
export type TaskStatus = 'todo' | 'in_progress' | 'blocked' | 'done';
export type TaskPriority = 'low' | 'medium' | 'high' | 'critical';
export type RequirementStatus = 'draft' | 'accepted' | 'implemented' | 'rejected';
export type CommitmentStatus = 'pending' | 'fulfilled' | 'missed' | 'cancelled';
export type FinancialStatus = 'pending' | 'paid' | 'overdue' | 'cancelled';
export type InvoiceStatus = 'draft' | 'sent' | 'paid' | 'overdue' | 'void';

export type BusinessEntityType =
  | 'client'
  | 'project'
  | 'milestone'
  | 'task'
  | 'requirement'
  | 'commitment'
  | 'receivable'
  | 'payable'
  | 'invoice';

export interface Client {
  id: string;
  name: string;
  company?: string;
  email?: string;
  phone?: string;
  status: ClientStatus;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface Project {
  id: string;
  clientId?: string;
  name: string;
  overview?: string;
  status: ProjectStatus;
  deadline?: Date;
  budget?: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  status: MilestoneStatus;
  dueDate?: Date;
  orderIndex: number;
  createdAt: Date;
}

export interface Task {
  id: string;
  projectId?: string;
  milestoneId?: string;
  title: string;
  status: TaskStatus;
  dueDate?: Date;
  blockedBy?: string[]; // Array of task IDs blocking this task
  priority: TaskPriority;
  createdAt: Date;
  updatedAt: Date;
}

export interface Requirement {
  id: string;
  clientId?: string;
  projectId?: string;
  title: string;
  description: string;
  status: RequirementStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface Commitment {
  id: string;
  clientId?: string;
  projectId?: string;
  title: string;
  action: string;
  person?: string;
  dueAt: Date;
  status: CommitmentStatus;
  reminderAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface Receivable {
  id: string;
  clientId?: string;
  projectId?: string;
  title: string;
  amount: number;
  currency: string;
  status: FinancialStatus;
  dueDate: Date;
  paidAt?: Date;
  isConfirmed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Payable {
  id: string;
  vendor: string;
  projectId?: string;
  title: string;
  amount: number;
  currency: string;
  status: FinancialStatus;
  dueDate: Date;
  paidAt?: Date;
  isConfirmed: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface Invoice {
  id: string;
  clientId?: string;
  projectId?: string;
  invoiceNumber: string;
  totalAmount: number;
  currency: string;
  status: InvoiceStatus;
  issueDate: Date;
  dueDate: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface EntityStatusHistory {
  id: string;
  entityId: string;
  entityType: BusinessEntityType;
  oldStatus: string;
  newStatus: string;
  reason?: string;
  changedAt: Date;
  actor?: string;
}

export interface ExtractedEntityCandidate {
  person?: string;
  action?: string;
  due?: Date;
  dueRaw?: string;
  topic?: string;
  amount?: number;
  currency?: string;
  status?: string;
  followUpRequired?: boolean;
  isFinancialAmbiguous?: boolean;
  confirmationPrompt?: string;
  project?: string;
}

export interface BusinessOperationalMetrics {
  activeProjects: number;
  overdueFollowUps: number;
  overdueReceivables: number;
  pendingReceivables: number;
  totalReceivableAmount: number;
  overdueReceivableAmount: number;
  blockingTasksCount: number;
  overdueCommitmentsCount: number;
}
