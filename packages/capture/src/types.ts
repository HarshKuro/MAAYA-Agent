import { Mode } from '@maaya/core';

export type InboxSource = 'cli' | 'voice';
export type InboxStatus = 'unsorted' | 'filed' | 'discarded';
export type TriageDestination = 'task' | 'commitment' | 'memory' | 'study_fact' | 'discard';

export interface TriageSuggestion {
  destination: TriageDestination;
  confidence: number;
  reason: string;
  extractedDetails?: Record<string, unknown>;
}

export interface InboxItem {
  id: string;
  rawText: string;
  activeMode: Mode | string;
  source: InboxSource;
  status: InboxStatus;
  destinationType?: string;
  destinationId?: string;
  triageSuggestion?: TriageSuggestion;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateInboxItemInput {
  id?: string;
  rawText: string;
  activeMode?: Mode | string;
  source?: InboxSource;
  createdAt?: Date;
}

export interface CaptureResult {
  item: InboxItem;
  isOfflineQueue: boolean;
  queuePath?: string;
}
