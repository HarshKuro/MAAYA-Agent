/**
 * Cross-Platform Native Audio Playback (Phase 10)
 *
 * Plays audio buffers directly to host system speakers:
 * - FFplay (Windows / macOS / Linux if available): low latency, format-agnostic, immediate kill
 * - Windows Fallback: PowerShell System.Media.SoundPlayer (.wav)
 * - macOS Fallback: /usr/bin/afplay
 * - Linux Fallback: aplay / paplay
 *
 * Supports immediate cancellation and termination on interruption.
 */

import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';

export class NativeAudioPlayer {
  private currentProcess?: ChildProcess;

  public static hasFfplay(): boolean {
    try {
      const res = spawnSync('ffplay', ['-version'], { stdio: 'ignore' });
      return res.status === 0;
    } catch {
      return false;
    }
  }

  public async playBuffer(audioBuffer: Buffer | Uint8Array, format: string = 'wav'): Promise<void> {
    if (!audioBuffer || audioBuffer.length < 100) {
      return;
    }

    const platform = os.platform();
    const tempFile = path.join(
      os.tmpdir(),
      `maaya_audio_${Date.now()}_${Math.random().toString(36).substring(7)}.${format}`
    );

    try {
      fs.writeFileSync(tempFile, Buffer.from(audioBuffer));

      if (platform === 'win32') {
        let played = false;
        // ffplay handles 24kHz (Kokoro), 22kHz (Sarvam), MP3, WAV, PCM, and all audio formats with ultra-low latency
        if (NativeAudioPlayer.hasFfplay()) {
          played = await this.runProcess('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'error', tempFile]);
        }
        // Fallback to PowerShell SoundPlayer with strict error handling if ffplay is not installed
        if (!played) {
          const script = `$ErrorActionPreference = 'Stop'; try { $p = New-Object System.Media.SoundPlayer '${tempFile.replace(/'/g, "''")}'; $p.PlaySync(); $p.Dispose(); exit 0 } catch { exit 1 }`;
          await this.runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script]);
        }
      } else if (NativeAudioPlayer.hasFfplay()) {
        await this.runProcess('ffplay', ['-nodisp', '-autoexit', '-loglevel', 'error', tempFile]);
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
        if (os.platform() === 'win32' && this.currentProcess.pid) {
          spawnSync('taskkill', ['/pid', String(this.currentProcess.pid), '/f', '/t'], { stdio: 'ignore' });
        } else {
          this.currentProcess.kill('SIGTERM');
        }
      } catch {
        // Safe ignore
      }
    }
    this.currentProcess = undefined;
  }

  private runProcess(cmd: string, args: string[]): Promise<boolean> {
    return new Promise((resolve) => {
      try {
        this.currentProcess = spawn(cmd, args, { stdio: 'ignore' });
        this.currentProcess.on('close', (code) => {
          this.currentProcess = undefined;
          resolve(code === 0);
        });
        this.currentProcess.on('error', () => {
          this.currentProcess = undefined;
          resolve(false);
        });
      } catch {
        this.currentProcess = undefined;
        resolve(false);
      }
    });
  }
}
