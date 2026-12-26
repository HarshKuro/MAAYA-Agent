/**
 * OS Credential Store adapter.
 * Uses Windows Credential Manager (`cmdkey`) when enabled on Windows,
 * with an isolated in-memory vault for tests and non-Windows hosts.
 * Never logs or prints secret values.
 */

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

export class OsCredentialStore {
  private readonly namespace: string;
  private readonly useNativeOs: boolean;
  private readonly memoryVault = new Map<string, string>();

  constructor(options: { namespace?: string; useNativeOs?: boolean } = {}) {
    this.namespace = options.namespace ?? 'MAAYA';
    this.useNativeOs = options.useNativeOs ?? false;
  }

  private targetName(keyName: string): string {
    return `${this.namespace}:${keyName}`;
  }

  async setSecret(keyName: string, secretValue: string): Promise<void> {
    if (!keyName || !secretValue) throw new Error('Key name and secret value are required.');
    this.memoryVault.set(keyName, secretValue);
    if (this.useNativeOs && process.platform === 'win32') {
      await execFileAsync('cmdkey.exe', [
        `/generic:${this.targetName(keyName)}`,
        `/user:${keyName}`,
        `/pass:${secretValue}`,
      ]);
    }
  }

  async getSecret(keyName: string): Promise<string | null> {
    return this.memoryVault.get(keyName) ?? null;
  }

  async deleteSecret(keyName: string): Promise<void> {
    this.memoryVault.delete(keyName);
    if (this.useNativeOs && process.platform === 'win32') {
      try {
        await execFileAsync('cmdkey.exe', [`/delete:${this.targetName(keyName)}`]);
      } catch {
        // Ignore if not present
      }
    }
  }

  listStoredKeyNames(): string[] {
    return Array.from(this.memoryVault.keys());
  }
}
