/**
 * Cross-Platform Native Microphone Recorder (Phase 10)
 *
 * Records high-quality 16kHz mono audio from host microphone:
 * - DirectShow (Windows) via FFmpeg with intelligent device selection
 *   (supports Bluetooth headsets, earbuds, and internal microphone arrays)
 * - AVFoundation (macOS) via FFmpeg or SoX rec
 * - ALSA / PulseAudio (Linux) via arecord or FFmpeg
 * - Fallback to PowerShell WinMM if FFmpeg is absent on Windows
 * - Audio energy and RMS validation to detect silence or muted inputs
 */

import { execSync, spawnSync } from 'node:child_process';
import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';

export interface AudioMetrics {
  rms: number;
  peakPercent: number;
  isSilent: boolean;
}

/**
 * Calculates Root-Mean-Square (RMS) amplitude and peak percentage
 * from an uncompressed 16-bit linear PCM WAV buffer.
 */
export function calculateWavMetrics(buffer: Buffer): AudioMetrics {
  if (!buffer || buffer.length < 44) {
    return { rms: 0, peakPercent: 0, isSilent: true };
  }

  let sum = 0;
  let count = 0;
  let max = 0;

  // 16-bit little-endian samples start after standard 44-byte WAV header
  for (let i = 44; i < buffer.length - 1; i += 2) {
    const sample = buffer.readInt16LE(i);
    const abs = Math.abs(sample);
    sum += sample * sample;
    if (abs > max) max = abs;
    count++;
  }

  const rms = count > 0 ? Math.sqrt(sum / count) : 0;
  const peakPercent = (max / 32767) * 100;
  // If RMS is below 8.0 or peak is below 0.8%, it is digital floor noise / silence
  const isSilent = rms < 8.0 || peakPercent < 0.8;

  return { rms, peakPercent, isSilent };
}

export class NativeAudioRecorder {
  private selectedDevice?: string;

  constructor(preferredDevice?: string) {
    this.selectedDevice = preferredDevice || process.env.MAAYA_AUDIO_DEVICE;
  }

  /**
   * Checks if ffmpeg is available in the current environment
   */
  public static hasFFmpeg(): boolean {
    try {
      const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' });
      return res.status === 0;
    } catch {
      return false;
    }
  }

  /**
   * Lists available hardware audio capture devices
   */
  public listDevices(): string[] {
    const platform = os.platform();
    if (platform === 'win32' && NativeAudioRecorder.hasFFmpeg()) {
      try {
        const res = spawnSync('ffmpeg', ['-list_devices', 'true', '-f', 'dshow', '-i', 'dummy'], {
          encoding: 'utf8',
        });
        const text = (res.stderr || '') + (res.stdout || '');
        const matches = [...text.matchAll(/"([^"]+)"\s+\(audio\)/g)].map((m) => m[1]);
        return matches;
      } catch {
        return [];
      }
    }
    return [];
  }

  /**
   * Intelligently selects the best default audio input device:
   * 1. MAAYA_AUDIO_DEVICE env var or user selection
   * 2. Connected Bluetooth earbuds / headset (e.g. CMF Buds, AirPods)
   * 3. Microphone Array or internal microphone
   * 4. First available input device
   */
  public getDefaultDevice(): string | undefined {
    const devices = this.listDevices();
    if (devices.length === 0) return undefined;

    const preferred = this.selectedDevice || process.env.MAAYA_AUDIO_DEVICE;
    if (preferred) {
      const match = devices.find((d) => d.toLowerCase().includes(preferred.toLowerCase()));
      if (match) return match;
    }

    // 1. Microphone Array (laptop built-in high-sensitivity beamforming microphones)
    const micArray = devices.find((d) => /microphone array|array/i.test(d));
    if (micArray) return micArray;

    // 2. Connected Bluetooth earbuds / headset
    const headset = devices.find((d) => /headset|buds|airpods|bluetooth|wireless/i.test(d));
    if (headset) return headset;

    // 3. Any other microphone
    const mic = devices.find((d) => /microphone|mic/i.test(d));
    if (mic) return mic;

    return devices[0];
  }

  public getActiveDevice(): string | undefined {
    return this.selectedDevice || this.getDefaultDevice();
  }

  public setDevice(deviceName: string): void {
    this.selectedDevice = deviceName;
  }

  /**
   * Records audio from the microphone for the specified duration in seconds.
   * Outputs 16kHz mono 16-bit linear PCM WAV for optimal STT accuracy.
   */
  public async recordDuration(seconds: number = 5, targetDevice?: string): Promise<Buffer | null> {
    const platform = os.platform();
    const duration = Math.max(1, Math.round(seconds));
    const tempFile = path.join(
      os.tmpdir(),
      `maaya_rec_${Date.now()}_${Math.random().toString(36).substring(7)}.wav`
    );

    try {
      if (platform === 'win32') {
        const hasFfmpeg = NativeAudioRecorder.hasFFmpeg();
        const device = targetDevice || this.getActiveDevice();

        if (hasFfmpeg && device) {
          // Record using FFmpeg DirectShow
          const args = [
            '-y',
            '-f',
            'dshow',
            '-i',
            `audio=${device}`,
            '-t',
            `${duration}`,
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'pcm_s16le',
            tempFile,
          ];
          spawnSync('ffmpeg', args, { stdio: 'ignore' });
        } else if (hasFfmpeg) {
          // Attempt generic DirectShow default
          const args = [
            '-y',
            '-f',
            'dshow',
            '-i',
            'audio=default',
            '-t',
            `${duration}`,
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'pcm_s16le',
            tempFile,
          ];
          spawnSync('ffmpeg', args, { stdio: 'ignore' });
        } else {
          // Fallback to WinMM PowerShell script
          const psScriptPath = path.join(os.tmpdir(), `maaya_rec_script_${Date.now()}.ps1`);
          const scriptContent = `
$code = @'
using System;
using System.Runtime.InteropServices;
public class WinMMRecorder {
    [DllImport("winmm.dll", EntryPoint = "mciSendStringA", ExactSpelling = true, CharSet = CharSet.Ansi, SetLastError = true)]
    public static extern int mciSendString(string command, string returnString, int returnLength, int hwndCallback);
}
'@
Add-Type -TypeDefinition $code;
[WinMMRecorder]::mciSendString('open new type waveaudio alias recsound', $null, 0, 0);
[WinMMRecorder]::mciSendString('set recsound time format ms', $null, 0, 0);
[WinMMRecorder]::mciSendString('set recsound alignment 2 bitspersample 16 samplespersec 16000 channels 1 bytespersec 32000', $null, 0, 0);
[WinMMRecorder]::mciSendString('record recsound', $null, 0, 0);
Start-Sleep -Seconds ${duration};
[WinMMRecorder]::mciSendString('save recsound "${tempFile.replace(/\\/g, '\\\\')}"', $null, 0, 0);
[WinMMRecorder]::mciSendString('close recsound', $null, 0, 0);
`;
          fs.writeFileSync(psScriptPath, scriptContent);
          try {
            execSync(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${psScriptPath}"`, {
              stdio: 'ignore',
            });
          } finally {
            try {
              fs.unlinkSync(psScriptPath);
            } catch {}
          }
        }
      } else if (platform === 'darwin') {
        if (NativeAudioRecorder.hasFFmpeg()) {
          const args = [
            '-y',
            '-f',
            'avfoundation',
            '-i',
            ':default',
            '-t',
            `${duration}`,
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'pcm_s16le',
            tempFile,
          ];
          spawnSync('ffmpeg', args, { stdio: 'ignore' });
        } else {
          try {
            execSync(`rec -q "${tempFile}" rate 16k channels 1 trim 0 ${duration}`, { stdio: 'ignore' });
          } catch {}
        }
      } else {
        // Linux
        try {
          execSync(`arecord -q -d ${duration} -r 16000 -c 1 -f S16_LE "${tempFile}"`, { stdio: 'ignore' });
        } catch {
          if (NativeAudioRecorder.hasFFmpeg()) {
            const args = [
              '-y',
              '-f',
              'pulse',
              '-i',
              'default',
              '-t',
              `${duration}`,
              '-ac',
              '1',
              '-ar',
              '16000',
              '-c:a',
              'pcm_s16le',
              tempFile,
            ];
            spawnSync('ffmpeg', args, { stdio: 'ignore' });
          }
        }
      }

      if (fs.existsSync(tempFile)) {
        const buffer = fs.readFileSync(tempFile);
        try {
          fs.unlinkSync(tempFile);
        } catch {}
        return buffer;
      }
      return null;
    } catch {
      return null;
    }
  }
}
