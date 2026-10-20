import pg from 'pg';
import { MemoryDomain } from '@maaya/core';
import { getPool } from '@maaya/memory';
import { KnowledgeSourceType, RankedContext, RAGQueryFilters } from '../types.js';
import { estimateTokens } from '../chunker.js';

export interface KeywordSearchOptions {
  pool?: pg.Pool;
  limit?: number;
}

export class KeywordSignalRetriever {
  private pool: pg.Pool;

  constructor(options: KeywordSearchOptions = {}) {
    this.pool = options.pool || getPool();
  }

  /**
   * Search across memories and document chunks using PostgreSQL Full-Text Search (ts_rank)
   * combined with pg_trgm similarity.
   */
  async search(
    query: string,
    domains: MemoryDomain[],
    filters: RAGQueryFilters = {},
    limit = 20
  ): Promise<RankedContext[]> {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return [];
    }

    const targetSources = filters.sourceTypes ?? [
      'structured_memory',
      'semantic_memory',
      'conversation',
      'knowledge_base',
    ];

    const results: RankedContext[] = [];

    // 1. Query memories table
    const searchMemories =
      targetSources.includes('structured_memory') ||
      targetSources.includes('semantic_memory') ||
      targetSources.includes('conversation');

    if (searchMemories) {
      const memoryConditions: string[] = [
        'domain = ANY($1::varchar[])',
        '(expires_at IS NULL OR expires_at > NOW())',
        `(to_tsvector('english', content) @@ plainto_tsquery('english', $2) OR similarity(content, $2) > 0.15 OR content ILIKE '%' || $2 || '%' OR (project_relation IS NOT NULL AND ($2 ILIKE '%' || project_relation || '%' OR $2 ILIKE '%project%')))`,
      ];
      const params: any[] = [domains, trimmedQuery];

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
          COALESCE(ts_rank(to_tsvector('english', content), plainto_tsquery('english', $2)), 0.0) * 0.7 +
          COALESCE(similarity(content, $2), 0.0) * 0.3 AS keyword_score
        FROM memories
        WHERE ${memoryConditions.join(' AND ')}
        ORDER BY keyword_score DESC
        LIMIT $${limitParamIndex}
      `;

      try {
        const memRes = await this.pool.query<any>(memorySql, params);
        for (const row of memRes.rows) {
          const score = parseFloat(row.keyword_score) || 0;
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
              score,
              tokenCount: estimateTokens(row.content),
              signals: {
                keywordScore: score,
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
        console.warn('Keyword search on memories failed:', (err as Error).message);
      }
    }

    // 2. Query document_chunks table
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
          COALESCE(ts_rank(to_tsvector('english', dc.content), plainto_tsquery('english', $2)), 0.0) * 0.7 +
          COALESCE(similarity(dc.content, $2), 0.0) * 0.3 AS keyword_score
        FROM document_chunks dc
        JOIN documents d ON dc.document_id = d.id
        WHERE dc.domain = ANY($1::varchar[])
          AND (to_tsvector('english', dc.content) @@ plainto_tsquery('english', $2)
               OR similarity(dc.content, $2) > 0.15
               OR dc.content ILIKE '%' || $2 || '%'
               OR d.title ILIKE '%' || $2 || '%')
        ORDER BY keyword_score DESC
        LIMIT $3
      `;

      try {
        const docRes = await this.pool.query<any>(docSql, [domains, trimmedQuery, limit]);
        for (const row of docRes.rows) {
          const score = parseFloat(row.keyword_score) || 0;
          results.push({
            id: row.id,
            sourceType: 'knowledge_base',
            domain: row.domain,
            content: row.content,
            score,
            tokenCount: row.token_count || estimateTokens(row.content),
            signals: {
              keywordScore: score,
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
        console.warn('Keyword search on document_chunks failed:', (err as Error).message);
      }
    }

    results.sort((a, b) => (b.signals.keywordScore ?? 0) - (a.signals.keywordScore ?? 0));
    return results.slice(0, limit);
  }
}
