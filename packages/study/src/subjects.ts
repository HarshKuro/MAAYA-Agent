import { Pool } from 'pg';
import { StudySubject } from './types.js';

export class StudySubjectRepository {
  private pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async create(name: string, overview?: string): Promise<StudySubject> {
    const slug = this.slugify(name);
    const id = `subj_${slug}`;
    const sql = `
      INSERT INTO study_subjects (id, name, slug, overview, created_at, updated_at)
      VALUES ($1, $2, $3, $4, NOW(), NOW())
      ON CONFLICT (slug) DO UPDATE
        SET name = EXCLUDED.name,
            overview = COALESCE(EXCLUDED.overview, study_subjects.overview),
            updated_at = NOW()
      RETURNING *
    `;
    const res = await this.pool.query(sql, [id, name.trim(), slug, overview?.trim() || null]);
    return this.mapRow(res.rows[0]);
  }

  async getOrCreate(name: string, overview?: string): Promise<StudySubject> {
    const slug = this.slugify(name);
    const existing = await this.getBySlug(slug);
    if (existing) return existing;
    return this.create(name, overview);
  }

  async getBySlug(slug: string): Promise<StudySubject | null> {
    const res = await this.pool.query('SELECT * FROM study_subjects WHERE slug = $1', [slug]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  async getById(id: string): Promise<StudySubject | null> {
    const res = await this.pool.query('SELECT * FROM study_subjects WHERE id = $1', [id]);
    if (res.rows.length === 0) return null;
    return this.mapRow(res.rows[0]);
  }

  async list(): Promise<StudySubject[]> {
    const res = await this.pool.query('SELECT * FROM study_subjects ORDER BY name ASC');
    return res.rows.map((r) => this.mapRow(r));
  }

  slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
  }

  private mapRow(row: any): StudySubject {
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      overview: row.overview || undefined,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
