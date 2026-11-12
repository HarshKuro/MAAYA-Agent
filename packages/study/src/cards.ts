import { Pool } from 'pg';
import { StudyCard } from './types.js';
import { calculateSM2 } from './sm2.js';

export interface CreateCardInput {
  id?: string;
  subjectId: string;
  front: string;
  back: string;
  easinessFactor?: number;
  intervalDays?: number;
  repetitions?: number;
  dueDate?: Date;
}

export class StudyCardRepository {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async createCard(input: CreateCardInput): Promise<StudyCard> {
    const id = input.id || `card_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`;
    const ef = input.easinessFactor ?? 2.5;
    const interval = input.intervalDays ?? 0;
    const reps = input.repetitions ?? 0;
    const dueDate = input.dueDate || new Date();

    const sql = `
      INSERT INTO study_cards (
        id, subject_id, prompt, answer, ease_factor, interval_days, repetitions, due_at, created_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
      RETURNING *
    `;

    const res = await this.pool.query(sql, [
      id,
      input.subjectId,
      input.front.trim(),
      input.back.trim(),
      ef,
      interval,
      reps,
      dueDate,
    ]);

    return this.mapRow(res.rows[0]);
  }

  async getCard(id: string): Promise<StudyCard | null> {
    const res = await this.pool.query('SELECT * FROM study_cards WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  async getDueCards(subjectId?: string, limit: number = 50): Promise<StudyCard[]> {
    const conditions = ['due_at <= NOW()'];
    const values: any[] = [];
    let idx = 1;

    if (subjectId) {
      conditions.push(`subject_id = $${idx++}`);
      values.push(subjectId);
    }

    values.push(limit);

    const sql = `
      SELECT * FROM study_cards
      WHERE ${conditions.join(' AND ')}
      ORDER BY due_at ASC
      LIMIT $${idx}
    `;

    const res = await this.pool.query(sql, values);
    return res.rows.map((r) => this.mapRow(r));
  }

  async listCardsBySubject(subjectId: string): Promise<StudyCard[]> {
    const sql = 'SELECT * FROM study_cards WHERE subject_id = $1 ORDER BY created_at ASC';
    const res = await this.pool.query(sql, [subjectId]);
    return res.rows.map((r) => this.mapRow(r));
  }

  /**
   * Applies the user's review quality rating (0..5) using SM-2,
   * updates the card's interval, repetitions, EF, and next due_at in the database.
   */
  async recordReview(cardId: string, rating: number, now: Date = new Date()): Promise<StudyCard> {
    const card = await this.getCard(cardId);
    if (!card) {
      throw new Error(`Study card with id "${cardId}" not found.`);
    }

    const sm2Result = calculateSM2(
      {
        easinessFactor: card.easinessFactor,
        intervalDays: card.intervalDays,
        repetitions: card.repetitions,
      },
      rating,
      now
    );

    const sql = `
      UPDATE study_cards
      SET ease_factor = $1,
          interval_days = $2,
          repetitions = $3,
          due_at = $4,
          last_reviewed_at = NOW()
      WHERE id = $5
      RETURNING *
    `;

    const res = await this.pool.query(sql, [
      sm2Result.easinessFactor,
      sm2Result.intervalDays,
      sm2Result.repetitions,
      sm2Result.dueDate,
      cardId,
    ]);

    return this.mapRow(res.rows[0]);
  }

  async deleteCard(id: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM study_cards WHERE id = $1', [id]);
    return (res.rowCount ?? 0) > 0;
  }

  private mapRow(row: any): StudyCard {
    return {
      id: row.id,
      subjectId: row.subject_id,
      front: row.prompt || row.front,
      back: row.answer || row.back,
      easinessFactor: Number(row.ease_factor || row.easiness_factor || 2.5),
      intervalDays: Number(row.interval_days || 1),
      repetitions: Number(row.repetitions || 0),
      dueDate: new Date(row.due_at || row.due_date),
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.last_reviewed_at || row.updated_at || row.created_at),
    };
  }
}
