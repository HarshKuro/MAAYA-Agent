export interface ObsidianExportFile {
  relativePath: string; // Relative to <vault>/MAAYA/
  absolutePath?: string;
  frontmatter: Record<string, any>;
  body: string;
  content: string; // Full formatted file content (frontmatter + body)
  sha256: string;
  entityType: string;
  entityId: string;
}

export interface ObsidianSyncOptions {
  vaultPath?: string;
  force?: boolean;
}

export interface ObsidianSyncResult {
  vaultDir: string;
  maayaDir: string;
  totalGenerated: number;
  filesWritten: number;
  filesUnchanged: number;
  driftDetectedCount: number;
  driftWarnings: string[];
}
