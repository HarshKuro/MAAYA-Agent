import pg from 'pg';
import {
  BaseDetectionRule,
  DetectionContext,
  NewProactiveNotification,
  ProactiveCategory,
  ProactiveDetectionResult,
  ProactivePriority,
} from '../types.js';
import { StudyCardRepository } from '@maaya/study';

export class StudyFlashcardDetectionRule implements BaseDetectionRule {
  readonly id = 'study_flashcard_rule';
  readonly name = 'Study Mode Due Flashcards Monitor';
  readonly category: ProactiveCategory = 'study_flashcards';
  readonly defaultPriority: ProactivePriority = 'low';
  readonly modeScope: ('work' | 'personal' | 'study')[] = ['study'];

  private pool: pg.Pool;
  private studyCardRepo: StudyCardRepository;

  constructor(pool: pg.Pool, studyCardRepo?: StudyCardRepository) {
    this.pool = pool;
    this.studyCardRepo = studyCardRepo ?? new StudyCardRepository(pool);
  }

  async evaluate(context: DetectionContext): Promise<ProactiveDetectionResult> {
    const notifications: NewProactiveNotification[] = [];

    // 1. Strict Mode Isolation (Only runs in study mode)
    if (context.mode !== 'study') {
      return { triggered: false, notifications: [] };
    }

    const maxCards = Number(context.thresholds?.maxCards ?? 10);
    const dueCards = await this.studyCardRepo.getDueCards(undefined, maxCards);

    if (dueCards.length > 0) {
      const topCard = dueCards[0];
      const count = dueCards.length;

      notifications.push({
        ruleId: this.id,
        category: this.category,
        evidenceType: 'study_card',
        evidenceId: topCard.id,
        title: `Spaced Repetition Review Due: ${count} Card${count > 1 ? 's' : ''}`,
        message: `You have ${count} flashcard${count > 1 ? 's' : ''} due for review in your study deck, starting with prompt: "${topCard.front}".`,
        activeMode: context.mode,
        priority: 'low',
      });
    }

    return {
      triggered: notifications.length > 0,
      notifications,
    };
  }
}

