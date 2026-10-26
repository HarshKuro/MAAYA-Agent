import { Pool } from 'pg';
import { ModelProvider } from '@maaya/models';
import { QuizQuestion, QuizResult } from './types.js';
import { StudyCardRepository } from './cards.js';

export interface QuizEngineOptions {
  pool: Pool;
  cardRepo?: StudyCardRepository;
  modelProvider?: ModelProvider;
}

export class StudyQuizEngine {
  private pool: Pool;
  private cardRepo: StudyCardRepository;
  private modelProvider?: ModelProvider;

  constructor(options: QuizEngineOptions) {
    this.pool = options.pool;
    this.cardRepo = options.cardRepo || new StudyCardRepository(options.pool);
    this.modelProvider = options.modelProvider;
  }

  /**
   * Generates a 3..5 question quiz from study cards or subject concepts.
   */
  async generateQuiz(subjectId: string, count: number = 3): Promise<QuizQuestion[]> {
    const cards = await this.cardRepo.listCardsBySubject(subjectId);
    const questions: QuizQuestion[] = [];

    // 1. Convert existing cards into quiz questions
    const shuffledCards = [...cards].sort(() => 0.5 - Math.random());
    for (const card of shuffledCards.slice(0, count)) {
      questions.push({
        id: `q_${card.id}`,
        subjectId,
        cardId: card.id,
        question: `What is the key explanation or definition for: "${card.front}"?`,
        answer: card.back,
        explanation: `Front prompt: "${card.front}" -> Target answer: "${card.back}"`,
        commonMisconception: 'Confusing related terms or omitting essential constraints.',
      });
    }

    // 2. If fewer cards than requested count, generate conceptual checks
    if (questions.length < count) {
      const needed = count - questions.length;
      for (let i = 1; i <= needed; i++) {
        questions.push({
          id: `q_gen_${subjectId}_${i}`,
          subjectId,
          question: `Explain a primary architectural or domain guarantee relevant to subject ID "${subjectId}" (Check #${i}).`,
          answer: 'State transitions must be invariant-preserving and resilient to failure.',
          explanation: 'Core understanding check of fundamental systemic behavior.',
          commonMisconception: 'Assuming unbounded execution without validation or fallback handling.',
        });
      }
    }

    return questions;
  }

  /**
   * Evaluates a user response against the expected answer.
   */
  evaluateAnswer(question: QuizQuestion, userAnswer: string): { correct: boolean; score: number; feedback: string } {
    const trimmedUser = userAnswer.trim().toLowerCase();
    const trimmedExpected = question.answer.trim().toLowerCase();

    // Check simple token overlap or semantic containment
    const userWords = trimmedUser.split(/\s+/).filter((w) => w.length > 3);
    const expectedWords = trimmedExpected.split(/\s+/).filter((w) => w.length > 3);

    let matchCount = 0;
    for (const w of userWords) {
      if (expectedWords.includes(w) || trimmedExpected.includes(w)) {
        matchCount++;
      }
    }

    const ratio = expectedWords.length > 0 ? matchCount / expectedWords.length : 1;
    const isCorrect = ratio >= 0.3 || trimmedExpected.includes(trimmedUser) || trimmedUser.includes(trimmedExpected);

    return {
      correct: isCorrect,
      score: isCorrect ? 1 : 0,
      feedback: isCorrect
        ? `Great answer! Matches key concept elements: ${question.explanation}`
        : `Incorrect or incomplete. Expected: ${question.answer}. Watch out: ${question.commonMisconception || 'review the explanation.'}`,
    };
  }

  /**
   * Records completed quiz performance in PostgreSQL study_quiz_results table.
   */
  async recordQuizResult(
    subjectId: string,
    score: number,
    totalQuestions: number,
    details?: Record<string, unknown>
  ): Promise<QuizResult> {
    const id = `quiz_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const sql = `
      INSERT INTO study_quiz_results (id, subject_id, score, total_questions, details, created_at)
      VALUES ($1, $2, $3, $4, $5, NOW())
      RETURNING *
    `;

    const res = await this.pool.query(sql, [
      id,
      subjectId,
      Math.max(0, Math.round(score)),
      Math.max(1, Math.round(totalQuestions)),
      details ? JSON.stringify(details) : null,
    ]);

    const row = res.rows[0];
    return {
      id: row.id,
      subjectId: row.subject_id,
      score: row.score,
      totalQuestions: row.total_questions,
      details: row.details || undefined,
      createdAt: new Date(row.created_at),
    };
  }
}
