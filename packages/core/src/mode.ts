export type Mode = 'work' | 'personal' | 'study';
export type MemoryDomain = 'work' | 'personal' | 'study' | 'global';

export interface ModeConfig {
  name: string;
  tone: string;
  opposition: boolean;
  insight: boolean;
  tutorCheck: boolean;
  criticPolicy: 'conditional' | 'always' | 'off';
  proactive: boolean;
  memoryWritePolicy: 'always' | 'explicit_only' | 'gated';
  allowedToolGroups: string[];
  description: string;
}

export class ModeRegistry {
  private modes = new Map<string, ModeConfig>();

  constructor() {
    this.registerDefaultModes();
  }

  private registerDefaultModes(): void {
    this.register('work', {
      name: 'work',
      tone: 'Chief-of-Staff: direct, concise, evidence-led',
      opposition: true,
      insight: true,
      tutorCheck: false,
      criticPolicy: 'conditional',
      proactive: true,
      memoryWritePolicy: 'always',
      allowedToolGroups: ['filesystem', 'terminal', 'crm', 'git'],
      description: 'Business and technical work, projects, clients, commitments',
    });

    this.register('personal', {
      name: 'personal',
      tone: 'Relaxed, informal, light',
      opposition: false,
      insight: false,
      tutorCheck: false,
      criticPolicy: 'conditional',
      proactive: false,
      memoryWritePolicy: 'explicit_only',
      allowedToolGroups: ['notes', 'calendar'],
      description: 'Casual, everyday talk with strict isolation from business entities',
    });

    this.register('study', {
      name: 'study',
      tone: 'Patient tutor, precise',
      opposition: false,
      insight: false,
      tutorCheck: true,
      criticPolicy: 'conditional',
      proactive: false,
      memoryWritePolicy: 'always',
      allowedToolGroups: ['flashcards', 'search'],
      description: 'Structured learning with facts, concrete examples, and Socratic tutor checks',
    });
  }

  register(name: string, config: ModeConfig): void {
    this.modes.set(name, config);
  }

  get(name: string): ModeConfig {
    const config = this.modes.get(name);
    if (!config) {
      throw new Error(`Unknown mode: '${name}'. Available modes: ${Array.from(this.modes.keys()).join(', ')}`);
    }
    return config;
  }

  has(name: string): boolean {
    return this.modes.has(name);
  }

  getAll(): ModeConfig[] {
    return Array.from(this.modes.values());
  }
}
