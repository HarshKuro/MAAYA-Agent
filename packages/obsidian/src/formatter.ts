import * as crypto from 'node:crypto';

export function computeSha256(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function formatFrontmatter(data: Record<string, any>): string {
  const lines: string[] = ['---'];
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      if (value.length === 0) {
        lines.push(`${key}: []`);
      } else {
        lines.push(`${key}:`);
        for (const item of value) {
          lines.push(`  - ${JSON.stringify(item)}`);
        }
      }
    } else if (typeof value === 'object' && !(value instanceof Date)) {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    } else if (value instanceof Date) {
      lines.push(`${key}: "${value.toISOString()}"`);
    } else {
      lines.push(`${key}: ${JSON.stringify(value)}`);
    }
  }
  lines.push('---');
  return lines.join('\n');
}

export function formatWikilink(target: string, alias?: string): string {
  const cleanTarget = target.trim();
  if (alias && alias.trim() && alias.trim() !== cleanTarget) {
    return `[[${cleanTarget}|${alias.trim()}]]`;
  }
  return `[[${cleanTarget}]]`;
}

export function buildMarkdownFile(
  frontmatter: Record<string, any>,
  title: string,
  sections: { heading?: string; content: string }[],
  relatedLinks: string[] = []
): string {
  const parts: string[] = [];
  parts.push(formatFrontmatter(frontmatter));
  parts.push('');
  parts.push(`# ${title}`);
  parts.push('');

  for (const sec of sections) {
    if (sec.heading) {
      parts.push(`## ${sec.heading}`);
      parts.push('');
    }
    parts.push(sec.content.trim());
    parts.push('');
  }

  if (relatedLinks.length > 0) {
    parts.push('## Related Links');
    parts.push('');
    for (const link of relatedLinks) {
      parts.push(`- ${formatWikilink(link)}`);
    }
    parts.push('');
  }

  return parts.join('\n').trim() + '\n';
}

export function buildIndexMarkdown(groups: {
  category: string;
  files: { title: string; relativePath: string }[];
}[]): string {
  const now = new Date();
  const frontmatter = {
    id: 'maaya-index-dashboard',
    type: 'dashboard',
    domain: 'global',
    updated_at: now.toISOString(),
    tags: ['maaya', 'dashboard', 'index'],
    source: 'maaya_export',
  };

  const lines: string[] = [];
  lines.push(formatFrontmatter(frontmatter));
  lines.push('');
  lines.push('# 🌌 MAAYA Knowledge Index');
  lines.push('');
  lines.push(`*Last generated on ${now.toISOString()} by MAAYA Personal Operating System.*`);
  lines.push('');

  for (const grp of groups) {
    lines.push(`## ${grp.category}`);
    lines.push('');
    if (grp.files.length === 0) {
      lines.push('*No entries recorded.*');
    } else {
      for (const f of grp.files) {
        // Obsidian wikilink to file path (without .md extension for standard Obsidian links)
        const linkPath = f.relativePath.replace(/\.md$/, '');
        lines.push(`- [[${linkPath}|${f.title}]]`);
      }
    }
    lines.push('');
  }

  return lines.join('\n').trim() + '\n';
}
