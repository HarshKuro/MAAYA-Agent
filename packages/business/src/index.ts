/**
 * MAAYA Business OS Module (Phase 6)
 */
export interface ClientRecord {
  id: string;
  name: string;
  status: 'active' | 'prospect' | 'archived';
}

export interface CommitmentRecord {
  id: string;
  clientId?: string;
  title: string;
  dueAt: Date;
  completed: boolean;
}
