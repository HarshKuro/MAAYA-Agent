/**
 * Continuous change-gated, timestamped ScreenCapturer.
 * Supports native Windows GDI+ capture and injectable FrameSource for tests/benchmarks.
 */

import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { ChangeGate } from './gate.js';
import { ScreenPrivacyFilter } from './privacy-filter.js';
import { FrameRing } from './ring.js';
import { CaptureConfig, DEFAULT_CAPTURE_CONFIG, ScreenFrame } from './types.js';

const execFileAsync = promisify(execFile);

export interface RawCaptureSample {
  width: number;
  height: number;
  jpegBytes: Buffer;
  activeApp: string | null;
  displayId?: number;
}

export interface FrameSource {
  capture(): Promise<RawCaptureSample>;
}

export class WindowsGdiFrameSource implements FrameSource {
  readonly quality: number;
  constructor(quality = 70) {
    this.quality = quality;
  }

  async capture(): Promise<RawCaptureSample> {
    const ps = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$b = [System.Windows.Forms.SystemInformation]::VirtualScreen
$bmp = New-Object System.Drawing.Bitmap($b.Width, $b.Height)
$g = [System.Drawing.Graphics]::FromImage($bmp)
$g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size)
$ms = New-Object System.IO.MemoryStream
$bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Jpeg)
$g.Dispose(); $bmp.Dispose()
$b64 = [Convert]::ToBase64String($ms.ToArray())
$ms.Dispose()
[PSCustomObject]@{ width=$b.Width; height=$b.Height; b64=$b64 } | ConvertTo-Json -Compress
`;
    const { stdout } = await execFileAsync('powershell.exe', ['-NoProfile', '-Command', ps], {
      maxBuffer: 25 * 1024 * 1024,
    });
    const parsed = JSON.parse(stdout.trim());
    return {
      width: parsed.width,
      height: parsed.height,
      jpegBytes: Buffer.from(parsed.b64, 'base64'),
      activeApp: null,
      displayId: 1,
    };
  }
}

export class FakeFrameSource implements FrameSource {
  private index = 0;
  private readonly samples: RawCaptureSample[];

  constructor(samples: RawCaptureSample[]) {
    this.samples = samples;
  }

  async capture(): Promise<RawCaptureSample> {
    const s = this.samples[Math.min(this.index, this.samples.length - 1)];
    this.index++;
    return s;
  }
}

export class ScreenCapturer {
  readonly config: CaptureConfig;
  readonly gate: ChangeGate;
  readonly ring: FrameRing;
  readonly privacy: ScreenPrivacyFilter;
  private readonly source: FrameSource;
  private seq = 0;

  constructor(source?: FrameSource, config: Partial<CaptureConfig> = {}) {
    this.config = { ...DEFAULT_CAPTURE_CONFIG, ...config };
    this.source = source ?? new WindowsGdiFrameSource(this.config.jpegQuality);
    this.gate = new ChangeGate(this.config.changeThreshold, this.config.heartbeatMs);
    this.ring = new FrameRing(30);
    this.privacy = new ScreenPrivacyFilter({
      mode: this.config.mode,
      targetApp: this.config.targetApp,
      excludedApps: this.config.excludedApps,
    });
  }

  async captureOnce(nowMs = Date.now()): Promise<ScreenFrame | null> {
    const sample = await this.source.capture();
    const priv = this.privacy.checkApp(sample.activeApp);
    if (!priv.allowed) {
      return null; // Masked / blocked for privacy
    }

    const decision = this.gate.check(sample.jpegBytes, sample.width, sample.height, nowMs);
    if (!decision.keep) {
      return null;
    }

    const hash = createHash('sha256').update(sample.jpegBytes).digest('hex').slice(0, 16);
    const frame: ScreenFrame = {
      seq: ++this.seq,
      ts: nowMs,
      width: sample.width,
      height: sample.height,
      jpegBytes: sample.jpegBytes,
      hash,
      changed: decision.changed,
      diffScore: decision.score,
      activeApp: sample.activeApp,
      displayId: sample.displayId ?? 1,
    };
    this.ring.push(frame);
    return frame;
  }
}
