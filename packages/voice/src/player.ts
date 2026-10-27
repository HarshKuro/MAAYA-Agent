/**
 * Cross-Platform Native Audio Playback (Phase 10)
 *
 * Plays audio buffers directly to host system speakers:
 * - Windows: PowerShell System.Media.SoundPlayer (.wav)
 * - macOS: /usr/bin/afplay
 * - Linux: aplay / paplay
 *
 * Supports immediate cancellation and termination on interruption.
 */

import { spawn, type ChildProcess } from 'node:child_process';
import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';

export class NativeAudioPlayer {
  private currentProcess?: ChildProcess;

  public async playBuffer(audioBuffer: Buffer | Uint8Array, format: string = 'wav'): Promise<void> {
    const platform = os.platform();
    const tempFile = path.join(
      os.tmpdir(),
      `maaya_audio_${Date.now()}_${Math.random().toString(36).substring(7)}.${format}`
    );

    try {
      fs.writeFileSync(tempFile, Buffer.from(audioBuffer));

      if (platform === 'win32') {
        const script = `$p = New-Object System.Media.SoundPlayer '${tempFile.replace(/'/g, "''")}'; $p.PlaySync(); $p.Dispose();`;
        await this.runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
      } else if (platform === 'darwin') {
        await this.runProcess('/usr/bin/afplay', [tempFile]);
      } else {
        try {
          await this.runProcess('aplay', [tempFile]);
        } catch {
          await this.runProcess('paplay', [tempFile]);
        }
      }
    } catch {
      // Safe fallback if audio hardware is unavailable or headless
    } finally {
      try {
        if (fs.existsSync(tempFile)) {
          fs.unlinkSync(tempFile);
        }
      } catch {
        // Safe ignore
      }
    }
  }

  public stop(): void {
    if (this.currentProcess && !this.currentProcess.killed) {
      try {
        this.currentProcess.kill('SIGTERM');
      } catch {
        // Safe ignore
      }
    }
    this.currentProcess = undefined;
  }

  private runProcess(cmd: string, args: string[]): Promise<void> {
    return new Promise((resolve) => {
      try {
        this.currentProcess = spawn(cmd, args, { stdio: 'ignore' });
        this.currentProcess.on('close', () => {
          this.currentProcess = undefined;
          resolve();
        });
        this.currentProcess.on('error', () => {
          this.currentProcess = undefined;
          resolve();
        });
      } catch {
        this.currentProcess = undefined;
        resolve();
      }
    });
  }
}
