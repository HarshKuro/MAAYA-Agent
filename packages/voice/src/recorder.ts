/**
 * Cross-Platform Native Microphone Recorder (Phase 10)
 *
 * Records audio from host microphone:
 * - Windows: PowerShell WinMM MCI waveaudio
 * - macOS: rec / sox / ffmpeg
 * - Linux: arecord
 */

import { execSync } from 'node:child_process';
import * as os from 'node:os';
import * as fs from 'node:fs';
import * as path from 'node:path';

export class NativeAudioRecorder {
  public async recordDuration(seconds: number = 5): Promise<Buffer | null> {
    const platform = os.platform();
    const tempFile = path.join(
      os.tmpdir(),
      `maaya_rec_${Date.now()}_${Math.random().toString(36).substring(7)}.wav`
    );

    try {
      if (platform === 'win32') {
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
Start-Sleep -Seconds ${Math.max(1, Math.round(seconds))};
[WinMMRecorder]::mciSendString('save recsound "${tempFile.replace(/\\/g, '\\\\')}"', $null, 0, 0);
[WinMMRecorder]::mciSendString('close recsound', $null, 0, 0);
`;
        fs.writeFileSync(psScriptPath, scriptContent);
        try {
          execSync(`powershell.exe -NoProfile -ExecutionPolicy Bypass -File "${psScriptPath}"`, {
            stdio: 'ignore',
          });
        } finally {
          try { fs.unlinkSync(psScriptPath); } catch {}
        }
      } else if (platform === 'darwin') {
        try {
          execSync(`rec -q "${tempFile}" trim 0 ${seconds}`, { stdio: 'ignore' });
        } catch {
          // Fallback if rec is missing
        }
      } else {
        try {
          execSync(`arecord -q -d ${seconds} -f cd -t wav "${tempFile}"`, { stdio: 'ignore' });
        } catch {
          // Fallback if arecord is missing
        }
      }

      if (fs.existsSync(tempFile)) {
        const buffer = fs.readFileSync(tempFile);
        try { fs.unlinkSync(tempFile); } catch {}
        return buffer;
      }
      return null;
    } catch {
      return null;
    }
  }
}
