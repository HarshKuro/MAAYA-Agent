/**
 * "maaya decisions" Command Module
 * Surfaces architectural and operational decisions logged in DECISIONS.md
 * and persistent memory store.
 */

import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { colors, glyphs, drawBox, divider } from '../ui/theme.js';

export interface DecisionRecord {
  id: string;
  title: string;
  date: string;
  phase: string;
  status: string;
  decision: string;
  why?: string;
}

export function parseDecisionsFile(filePath: string): DecisionRecord[] {
  if (!existsSync(filePath)) {
    return [];
  }

  const content = readFileSync(filePath, 'utf-8');
  const sections = content.split(/^##\s+/m);
  const records: DecisionRecord[] = [];

  for (const sec of sections) {
    if (!sec.trim() || sec.startsWith('# MAAYA')) continue;

    const lines = sec.split('\n');
    const headerLine = lines[0]?.trim() || '';
    const match = headerLine.match(/^(D-\d+)\s*—\s*(.*)$/);
    if (!match) continue;

    const id = match[1];
    const title = match[2];

    let date = 'unknown';
    let phase = 'unknown';
    let status = 'accepted';
    let decision = '';
    let why = '';

    for (const l of lines.slice(1)) {
      const trimmed = l.trim();
      if (trimmed.startsWith('- Date:')) {
        const parts = trimmed.split('-').map((p) => p.trim());
        for (const p of parts) {
          if (p.startsWith('Date:')) date = p.replace('Date:', '').trim();
          if (p.startsWith('Phase:')) phase = p.replace('Phase:', '').trim();
          if (p.startsWith('Status:')) status = p.replace('Status:', '').trim();
        }
      } else if (trimmed.startsWith('- Decision:')) {
        decision = trimmed.replace('- Decision:', '').trim();
      } else if (trimmed.startsWith('- Why:')) {
        why = trimmed.replace('- Why:', '').trim();
      }
    }

    records.push({
      id,
      title,
      date,
      phase,
      status,
      decision,
      why,
    });
  }

  return records;
}

export function formatDecisionsList(
  decisions: DecisionRecord[],
  query?: string
): string {
  let filtered = decisions;
  if (query) {
    const q = query.toLowerCase();
    filtered = decisions.filter(
      (d) =>
        d.id.toLowerCase().includes(q) ||
        d.title.toLowerCase().includes(q) ||
        d.decision.toLowerCase().includes(q)
    );
  }

  if (filtered.length === 0) {
    return `\n${colors.muted('No decisions found matching query.')}\n`;
  }

  const out: string[] = [];
  out.push(`\n${colors.bold('MAAYA DECISION LOG')} (${filtered.length} entries):`);
  out.push(divider(60));

  for (const d of filtered) {
    const statusColor = d.status === 'accepted' ? colors.success : colors.warning;
    const header = `${colors.bold(colors.cyan(d.id))} — ${colors.highlight(d.title)}`;
    const meta = `${colors.muted('Phase:')} ${d.phase}  ${colors.muted('Date:')} ${d.date}  ${colors.muted('Status:')} ${statusColor(d.status)}`;
    const body = `${glyphs.arrow} ${colors.white(d.decision)}`;

    out.push(header);
    out.push(`  ${meta}`);
    out.push(`  ${body}`);
    if (d.why) {
      out.push(`  ${colors.dim('Why: ' + d.why)}`);
    }
    out.push(divider(60));
  }

  return out.join('\n');
}
