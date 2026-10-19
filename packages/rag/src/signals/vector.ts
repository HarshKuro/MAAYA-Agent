import pg from 'pg';
import { MemoryDomain } from '@maaya/core';
import { getPool } from '@maaya/memory';
import { KnowledgeSourceType, RankedContext, RAGQueryFilters } from '../types.js';
import { estimateTokens } from '../chunker.js';

export interface VectorSearchOptions {
  pool?: pg.Pool;
  limit?: number;
}

export class VectorSignalRetriever {
  private pool: pg.Pool;

  constructor(options: VectorSearchOptions = {}) {
    this.pool = options.pool || getPool();
  }

  /**
   * Format vector for pgvector query parameter.
   */
  private formatVector(embedding: number[]): string {
    return `[${embedding.join(',')}]`;
  }

  /**
   * Search across memories (structured and semantic) and document chunks using pgvector cosine distance.
   */
  async search(
    queryEmbedding: number[],
    domains: MemoryDomain[],
    filters: RAGQueryFilters = {},
    limit = 20
  ): Promise<RankedContext[]> {
    if (!queryEmbedding || queryEmbedding.length === 0) {
      return [];
    }

    const vectorStr = this.formatVector(queryEmbedding);
    const targetSources = filters.sourceTypes ?? [
      'structured_memory',
      'semantic_memory',
      'conversation',
      'knowledge_base',
    ];

    const results: RankedContext[] = [];

    // 1. Query memories table if structured_memory, semantic_memory, or conversation is included
    const searchMemories =
      targetSources.includes('structured_memory') ||
      targetSources.includes('semantic_memory') ||
      targetSources.includes('conversation');

    if (searchMemories) {
      const memoryConditions: string[] = [
        'domain = ANY($1::varchar[])',
        'embedding IS NOT NULL',
        '(expires_at IS NULL OR expires_at > NOW())',
      ];
      const params: any[] = [domains, vectorStr];

      if (filters.memoryTypes && filters.memoryTypes.length > 0) {
        params.push(filters.memoryTypes);
        memoryConditions.push(`type = ANY($${params.length}::varchar[])`);
      }
      if (filters.project) {
        params.push(filters.project);
        memoryConditions.push(`project_relation = $${params.length}`);
      }
      if (filters.person) {
        params.push(filters.person);
        memoryConditions.push(`person_relation = $${params.length}`);
      }

      params.push(limit);
      const limitParamIndex = params.length;

      const memorySql = `
        SELECT
          id,
          domain,
          type,
          content,
          importance,
          confidence,
          source,
          created_at,
          related_entities,
          project_relation,
          person_relation,
          metadata,
          1 - (embedding <=> $2::vector) AS similarity
        FROM memories
        WHERE ${memoryConditions.join(' AND ')}
        ORDER BY similarity DESC
        LIMIT $${limitParamIndex}
      `;

      try {
        const memRes = await this.pool.query<any>(memorySql, params);
        for (const row of memRes.rows) {
          const sim = parseFloat(row.similarity) || 0;
          let sourceType: KnowledgeSourceType = 'structured_memory';
          if (row.source === 'conversation') {
            sourceType = 'conversation';
          } else if (
            ['EXPERIENCE', 'FAILURE', 'OBSERVATION', 'CONTEXT', 'INSIGHT'].includes(
              String(row.type).toUpperCase()
            )
          ) {
            sourceType = 'semantic_memory';
          }

          if (targetSources.includes(sourceType)) {
            results.push({
              id: row.id,
              sourceType,
              domain: row.domain,
              content: row.content,
              score: Math.max(0, sim),
              tokenCount: estimateTokens(row.content),
              signals: {
                vectorScore: Math.max(0, sim),
              },
              metadata: {
                memoryType: row.type,
                importance: parseFloat(row.importance),
                confidence: parseFloat(row.confidence),
                source: row.source,
                relatedEntities: row.related_entities,
                projectRelation: row.project_relation,
                personRelation: row.person_relation,
                ...row.metadata,
              },
              createdAt: new Date(row.created_at),
            });
          }
        }
      } catch (err) {
        // Table or index may be missing during isolated unit runs
        console.warn('Vector search on memories failed:', (err as Error).message);
      }
    }

    // 2. Query document_chunks table if knowledge_base is included
    if (targetSources.includes('knowledge_base')) {
      const docSql = `
        SELECT
          dc.id,
          dc.document_id,
          dc.domain,
          dc.chunk_index,
          dc.content,
          dc.token_count,
          dc.created_at,
          dc.metadata,
          d.title AS doc_title,
          d.source_type AS doc_source_type,
          1 - (dc.embedding <=> $2::vector) AS similarity
        FROM document_chunks dc
        JOIN documents d ON dc.document_id = d.id
        WHERE dc.domain = ANY($1::varchar[])
          AND dc.embedding IS NOT NULL
        ORDER BY similarity DESC
        LIMIT $3
      `;

      try {
        const docRes = await this.pool.query<any>(docSql, [domains, vectorStr, limit]);
        for (const row of docRes.rows) {
          const sim = parseFloat(row.similarity) || 0;
          results.push({
            id: row.id,
            sourceType: 'knowledge_base',
            domain: row.domain,
            content: row.content,
            score: Math.max(0, sim),
            tokenCount: row.token_count || estimateTokens(row.content),
            signals: {
              vectorScore: Math.max(0, sim),
            },
            metadata: {
              documentId: row.document_id,
              documentTitle: row.doc_title,
              sourceType: row.doc_source_type,
              chunkIndex: row.chunk_index,
              ...row.metadata,
            },
            createdAt: new Date(row.created_at),
          });
        }
      } catch (err) {
        console.warn('Vector search on document_chunks failed:', (err as Error).message);
      }
    }

    // Sort by vector score descending
    results.sort((a, b) => (b.signals.vectorScore ?? 0) - (a.signals.vectorScore ?? 0));
    return results.slice(0, limit);
  }
}
