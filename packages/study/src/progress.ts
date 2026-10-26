import { Pool } from 'pg';
import { SubjectProgress, StudySubject } from './types.js';
import { StudySubjectRepository } from './subjects.js';

export class StudyProgressTracker {
  private pool: Pool;
  private subjectRepo: StudySubjectRepository;

  constructor(pool: Pool, subjectRepo?: StudySubjectRepository) {
    this.pool = pool;
    this.subjectRepo = subjectRepo || new StudySubjectRepository(pool);
  }

  /**
   * Calculates progress metrics for a single study subject.
   */
  async getSubjectProgress(subjectId: string): Promise<SubjectProgress> {
    const subject = await this.subjectRepo.getById(subjectId);
    if (!subject) {
      throw new Error(`Subject with id "${subjectId}" not found.`);
    }

    // 1. Card statistics
    const cardStatsRes = await this.pool.query(
      `SELECT
         COUNT(*)::int AS total_cards,
         COUNT(*) FILTER (WHERE due_date <= NOW())::int AS due_cards,
         COUNT(*) FILTER (WHERE repetitions > 0)::int AS reviewed_cards,
         COUNT(*) FILTER (WHERE repetitions > 0 AND easiness_factor >= 2.0)::int AS retained_cards
       FROM study_cards
       WHERE subject_id = $1`,
      [subjectId]
    );

    const cardRow = cardStatsRes.rows[0];
    const totalCards = cardRow.total_cards || 0;
    const dueCards = cardRow.due_cards || 0;
    const reviewedCards = cardRow.reviewed_cards || 0;
    const retainedCards = cardRow.retained_cards || 0;

    const retentionRate =
      reviewedCards > 0 ? Math.round((retainedCards / reviewedCards) * 100) : 100;

    // 2. Quiz statistics
    const quizStatsRes = await this.pool.query(
      `SELECT
         COUNT(*)::int AS quizzes_taken,
         COALESCE(AVG(score::float / NULLIF(total_questions, 0)), 0) * 100 AS avg_score
       FROM study_quiz_results
       WHERE subject_id = $1`,
      [subjectId]
    );

    const quizRow = quizStatsRes.rows[0];
    const quizzesTaken = quizRow.quizzes_taken || 0;
    const averageQuizScore = Math.round(Number(quizRow.avg_score) || 0);

    return {
      subject,
      totalCards,
      dueCards,
      reviewedCards,
      retentionRate,
      quizzesTaken,
      averageQuizScore,
    };
  }

  /**
   * Returns progress for all registered study subjects.
   */
  async getAllProgress(): Promise<SubjectProgress[]> {
    const subjects = await this.subjectRepo.list();
    const progressList: SubjectProgress[] = [];

    for (const sub of subjects) {
      const p = await this.getSubjectProgress(sub.id);
      progressList.push(p);
    }

    return progressList;
  }
}
