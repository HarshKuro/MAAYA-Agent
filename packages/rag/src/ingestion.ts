import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import pg from 'pg';
import { ModelProvider } from '@maaya/models';
import { getPool } from '@maaya/memory';
import { DocumentChunk, DocumentRecord, IngestionOptions } from './types.js';
import { chunkText, estimateTokens } from './chunker.js';

export interface IngestionInput extends IngestionOptions {
  content: string;
}

export class DocumentIngestionPipeline {
  private pool: pg.Pool;
  private modelProvider?: ModelProvider;

  constructor(options: { pool?: pg.Pool; modelProvider?: ModelProvider } = {}) {
    this.pool = options.pool || getPool();
    this.modelProvider = options.modelProvider;
  }

  /**
   * Format vector array for pgvector input (e.g. '[0.1,0.2,...]').
   */
  private formatVector(embedding?: number[]): string | null {
    if (!embedding || embedding.length === 0) return null;
    return `[${embedding.join(',')}]`;
  }

  /**
   * Ingest raw text as a document with overlapping chunks.
   */
  async ingestText(input: IngestionInput): Promise<{ document: DocumentRecord; chunks: DocumentChunk[] }> {
    const documentId = randomUUID();
    const now = new Date();
    const domain = input.domain;
    const title = input.title;
    const sourceType = input.sourceType || 'text';
    const sourcePath = input.sourcePath;
    const metadata = input.metadata || {};

    const rawChunks = chunkText(input.content, {
      chunkSize: input.chunkSize,
      chunkOverlap: input.chunkOverlap,
    });

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');

      // Insert document header
      const docRes = await client.query<any>(
        `INSERT INTO documents (id, domain, title, source_type, source_path, created_at, updated_at, metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $6, $7)
         RETURNING *`,
        [documentId, domain, title, sourceType, sourcePath || null, now, JSON.stringify(metadata)]
      );

      const documentRow = docRes.rows[0];
      const document: DocumentRecord = {
        id: documentRow.id,
        domain: documentRow.domain,
        title: documentRow.title,
        sourceType: documentRow.source_type,
        sourcePath: documentRow.source_path || undefined,
        createdAt: new Date(documentRow.created_at),
        updatedAt: new Date(documentRow.updated_at),
        metadata: documentRow.metadata,
      };

      const chunks: DocumentChunk[] = [];

      for (const rc of rawChunks) {
        const chunkId = randomUUID();
        let embedding: number[] | undefined;

        if (this.modelProvider && typeof this.modelProvider.embed === 'function') {
          try {
            const embedVectors = await this.modelProvider.embed(rc.content);
            if (Array.isArray(embedVectors) && embedVectors.length > 0 && Array.isArray(embedVectors[0])) {
              embedding = embedVectors[0];
            }
          } catch {
            // Fallback: continue without embedding
            embedding = undefined;
          }
        }

        const formattedVector = this.formatVector(embedding);

        const chunkRes = await client.query<any>(
          `INSERT INTO document_chunks (id, document_id, domain, chunk_index, content, token_count, embedding, created_at, metadata)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id, document_id, domain, chunk_index, content, token_count, created_at, metadata`,
          [
            chunkId,
            documentId,
            domain,
            rc.chunkIndex,
            rc.content,
            rc.tokenCount || estimateTokens(rc.content),
            formattedVector,
            now,
            JSON.stringify({ ...metadata, startChar: rc.startChar, endChar: rc.endChar }),
          ]
        );

        const row = chunkRes.rows[0];
        chunks.push({
          id: row.id,
          documentId: row.document_id,
          domain: row.domain,
          chunkIndex: row.chunk_index,
          content: row.content,
          tokenCount: row.token_count,
          embedding,
          createdAt: new Date(row.created_at),
          metadata: row.metadata,
        });
      }

      await client.query('COMMIT');
      return { document, chunks };
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(`Failed to ingest document '${title}': ${(err as Error).message}`);
    } finally {
      client.release();
    }
  }

  /**
   * Ingest a local file by path.
   */
  async ingestFile(filePath: string, options: Omit<IngestionOptions, 'sourcePath'>): Promise<{ document: DocumentRecord; chunks: DocumentChunk[] }> {
    const content = await readFile(filePath, 'utf-8');
    const title = options.title || basename(filePath);

    return this.ingestText({
      ...options,
      title,
      sourcePath: filePath,
      sourceType: options.sourceType || 'file',
      content,
    });
  }

  /**
   * Get document by id.
   */
  async getDocument(documentId: string): Promise<DocumentRecord | null> {
    const res = await this.pool.query<any>('SELECT * FROM documents WHERE id = $1', [documentId]);
    if (res.rows.length === 0) return null;
    const r = res.rows[0];
    return {
      id: r.id,
      domain: r.domain,
      title: r.title,
      sourceType: r.source_type,
      sourcePath: r.source_path || undefined,
      createdAt: new Date(r.created_at),
      updatedAt: new Date(r.updated_at),
      metadata: r.metadata,
    };
  }

  /**
   * Get chunks for a document.
   */
  async getChunks(documentId: string): Promise<DocumentChunk[]> {
    const res = await this.pool.query<any>(
      'SELECT id, document_id, domain, chunk_index, content, token_count, created_at, metadata FROM document_chunks WHERE document_id = $1 ORDER BY chunk_index ASC',
      [documentId]
    );
    return res.rows.map((r) => ({
      id: r.id,
      documentId: r.document_id,
      domain: r.domain,
      chunkIndex: r.chunk_index,
      content: r.content,
      tokenCount: r.token_count,
      createdAt: new Date(r.created_at),
      metadata: r.metadata,
    }));
  }

  /**
   * Delete document and cascade chunks.
   */
  async deleteDocument(documentId: string): Promise<boolean> {
    const res = await this.pool.query('DELETE FROM documents WHERE id = $1', [documentId]);
    return (res.rowCount ?? 0) > 0;
  }
}
