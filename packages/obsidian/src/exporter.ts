import { Pool } from 'pg';
import { MemoryRepository } from '@maaya/memory';
import { ClientRepository, ProjectRepository, CommitmentRepository } from '@maaya/business';
import { StudySubjectRepository, StudyCardRepository } from '@maaya/study';
import { ObsidianExportFile } from './types.js';
import {
  slugify,
  computeSha256,
  buildMarkdownFile,
  buildIndexMarkdown,
  formatWikilink,
} from './formatter.js';

export class ObsidianExporter {
  private pool: Pool;
  private memoryRepo: MemoryRepository;
  private clientRepo: ClientRepository;
  private projectRepo: ProjectRepository;
  private commitmentRepo: CommitmentRepository;
  private subjectRepo: StudySubjectRepository;
  private cardRepo: StudyCardRepository;

  constructor(pool: Pool) {
    this.pool = pool;
    this.memoryRepo = new MemoryRepository(pool);
    this.clientRepo = new ClientRepository(pool);
    this.projectRepo = new ProjectRepository(pool);
    this.commitmentRepo = new CommitmentRepository(pool);
    this.subjectRepo = new StudySubjectRepository(pool);
    this.cardRepo = new StudyCardRepository(pool);
  }

  /**
   * Generates complete set of Obsidian markdown files for the vault.
   * STRICT SECURITY GUARANTEE: Excludes all FINANCIAL memories, bank details, and financial tables.
   */
  async generateExportFiles(): Promise<ObsidianExportFile[]> {
    const files: ObsidianExportFile[] = [];
    const indexSections: { category: string; files: { title: string; relativePath: string }[] }[] = [
      { category: 'Work: Clients', files: [] },
      { category: 'Work: Projects', files: [] },
      { category: 'Work: Commitments', files: [] },
      { category: 'Personal Notes & Memories', files: [] },
      { category: 'Study Subjects & Knowledge', files: [] },
    ];

    // 1. Export Business Clients
    const clients = await this.clientRepo.listClients();
    for (const client of clients) {
      const slug = `${slugify(client.name)}-${client.id.slice(-6)}`;
      const relativePath = `work/clients/${slug}.md`;
      const frontmatter = {
        id: client.id,
        domain: 'work',
        type: 'client',
        status: client.status,
        company: client.company || null,
        email: client.email || null,
        updated_at: client.updatedAt.toISOString(),
        tags: ['client', 'business', client.status],
        source: 'maaya_business',
      };

      const sections = [
        {
          heading: 'Overview',
          content: client.notes || `Client profile for ${client.name}. Status: ${client.status}.`,
        },
      ];

      const content = buildMarkdownFile(frontmatter, client.name, sections);
      const sha256 = computeSha256(content);

      files.push({
        relativePath,
        frontmatter,
        body: content,
        content,
        sha256,
        entityType: 'client',
        entityId: client.id,
      });

      indexSections[0].files.push({ title: client.name, relativePath });
    }

    // 2. Export Business Projects
    const projects = await this.projectRepo.listProjects();
    for (const proj of projects) {
      const slug = `${slugify(proj.name)}-${proj.id.slice(-6)}`;
      const relativePath = `work/projects/${slug}.md`;
      const frontmatter = {
        id: proj.id,
        domain: 'work',
        type: 'project',
        status: proj.status,
        deadline: proj.deadline ? proj.deadline.toISOString() : null,
        updated_at: proj.updatedAt.toISOString(),
        tags: ['project', 'business', proj.status],
        source: 'maaya_business',
      };

      const relatedLinks: string[] = [];
      if (proj.clientId) {
        const client = clients.find((c) => c.id === proj.clientId);
        if (client) {
          relatedLinks.push(`work/clients/${slugify(client.name)}-${client.id.slice(-6)}`);
        }
      }

      const sections = [
        {
          heading: 'Project Details',
          content: proj.overview || `Project ${proj.name}. Current status: ${proj.status}.`,
        },
      ];

      const content = buildMarkdownFile(frontmatter, proj.name, sections, relatedLinks);
      const sha256 = computeSha256(content);

      files.push({
        relativePath,
        frontmatter,
        body: content,
        content,
        sha256,
        entityType: 'project',
        entityId: proj.id,
      });

      indexSections[1].files.push({ title: proj.name, relativePath });
    }

    // 3. Export Business Commitments
    const commitments = await this.commitmentRepo.listCommitments();
    for (const comm of commitments) {
      const slug = `${slugify(comm.title)}-${comm.id.slice(-6)}`;
      const relativePath = `work/commitments/${slug}.md`;
      const frontmatter = {
        id: comm.id,
        domain: 'work',
        type: 'commitment',
        status: comm.status,
        person: comm.person || null,
        due_at: comm.dueAt ? comm.dueAt.toISOString() : null,
        updated_at: comm.updatedAt.toISOString(),
        tags: ['commitment', 'business', comm.status],
        source: 'maaya_business',
      };

      const relatedLinks: string[] = [];
      if (comm.person) {
        relatedLinks.push(comm.person);
      }
      if (comm.projectId) {
        const proj = projects.find((p) => p.id === comm.projectId);
        if (proj) {
          relatedLinks.push(`work/projects/${slugify(proj.name)}-${proj.id.slice(-6)}`);
        }
      }

      const sections = [
        {
          heading: 'Action Promised',
          content: comm.action,
        },
      ];

      const content = buildMarkdownFile(frontmatter, comm.title, sections, relatedLinks);
      const sha256 = computeSha256(content);

      files.push({
        relativePath,
        frontmatter,
        body: content,
        content,
        sha256,
        entityType: 'commitment',
        entityId: comm.id,
      });

      indexSections[2].files.push({ title: comm.title, relativePath });
    }

    // 4. Export Personal & Identity Memories (EXCLUDING FINANCIAL)
    const memories = await this.memoryRepo.list({ minConfidence: 0.5 });
    for (const mem of memories) {
      // SECURITY REQUIREMENT: FINANCIAL memories are strictly forbidden from export
      if (mem.type === 'FINANCIAL') {
        continue;
      }

      const title = mem.content.slice(0, 50).replace(/[^a-zA-Z0-9\s]/g, '').trim() || 'Note';
      const slug = `${slugify(title)}-${mem.id.slice(-6)}`;
      const subfolder = mem.domain === 'work' ? 'work/notes' : 'personal/notes';
      const relativePath = `${subfolder}/${slug}.md`;

      const frontmatter = {
        id: mem.id,
        domain: mem.domain,
        type: mem.type,
        importance: mem.importance,
        confidence: mem.confidence,
        source: mem.source,
        updated_at: mem.updatedAt.toISOString(),
        tags: ['memory', mem.domain, mem.type.toLowerCase()],
      };

      const links: string[] = [];
      if (mem.personRelation) links.push(mem.personRelation);
      if (mem.projectRelation) links.push(mem.projectRelation);
      if (mem.relatedEntities && Array.isArray(mem.relatedEntities)) {
        for (const entity of mem.relatedEntities) {
          if (entity.name) links.push(entity.name);
        }
      }

      const sections = [{ content: mem.content }];
      const content = buildMarkdownFile(frontmatter, title, sections, links);
      const sha256 = computeSha256(content);

      files.push({
        relativePath,
        frontmatter,
        body: content,
        content,
        sha256,
        entityType: 'memory',
        entityId: mem.id,
      });

      if (mem.domain === 'personal') {
        indexSections[3].files.push({ title, relativePath });
      }
    }

    // 5. Export Study Subjects & Flashcards
    const subjects = await this.subjectRepo.list();
    for (const subj of subjects) {
      const slug = subj.slug;
      const relativePath = `study/${slug}/Overview.md`;
      const frontmatter = {
        id: subj.id,
        domain: 'study',
        type: 'subject',
        name: subj.name,
        slug: subj.slug,
        updated_at: subj.updatedAt.toISOString(),
        tags: ['study', 'subject', subj.slug],
        source: 'maaya_study',
      };

      const cards = await this.cardRepo.listCardsBySubject(subj.id);
      const cardListText =
        cards.length > 0
          ? cards.map((c: { front: string; back: string }, i: number) => `${i + 1}. **Q:** ${c.front}\n   - **A:** ${c.back}`).join('\n\n')
          : '*No flashcards created yet.*';

      const sections = [
        {
          heading: 'Subject Overview',
          content: subj.overview || `Study curriculum and notes for ${subj.name}.`,
        },
        {
          heading: 'Flashcards & Invariants',
          content: cardListText,
        },
      ];

      const content = buildMarkdownFile(frontmatter, subj.name, sections);
      const sha256 = computeSha256(content);

      files.push({
        relativePath,
        frontmatter,
        body: content,
        content,
        sha256,
        entityType: 'study_subject',
        entityId: subj.id,
      });

      indexSections[4].files.push({ title: subj.name, relativePath });
    }

    // 6. Build Root Index.md
    const indexContent = buildIndexMarkdown(indexSections);
    files.push({
      relativePath: 'Index.md',
      frontmatter: { id: 'maaya-index-dashboard' },
      body: indexContent,
      content: indexContent,
      sha256: computeSha256(indexContent),
      entityType: 'dashboard',
      entityId: 'dashboard',
    });

    return files;
  }
}
