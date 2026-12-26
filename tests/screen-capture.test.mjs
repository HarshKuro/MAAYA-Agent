import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ChangeGate,
  fitSize,
  FrameRing,
  DisplayManager,
  ScreenPrivacyFilter,
  WindowsUiaInspector,
  ScreenCapturer,
  FakeFrameSource,
} from '../packages/screen/dist/index.js';

describe('@maaya/screen — ChangeGate, FrameRing, Displays, Privacy & UIA', () => {
  it('1. fitSize preserves aspect ratio without upscaling', () => {
    assert.deepEqual(fitSize(2560, 1440, 1280), [1280, 720]);
    assert.deepEqual(fitSize(800, 600, 1280), [800, 600]);
  });

  it('2. ChangeGate drops identical frames and keeps changed or heartbeat frames', () => {
    const gate = new ChangeGate(1.5, 2000);
    const bufA = Buffer.alloc(256, 10);
    const bufB = Buffer.alloc(256, 200);

    assert.equal(gate.check(bufA, 1280, 720, 1000).keep, true);
    assert.equal(gate.check(bufA, 1280, 720, 1500).keep, false); // identical, before heartbeat
    const hb = gate.check(bufA, 1280, 720, 3500);
    assert.equal(hb.keep, true);
    assert.equal(hb.changed, false); // heartbeat

    const ch = gate.check(bufB, 1280, 720, 3600);
    assert.equal(ch.keep, true);
    assert.equal(ch.changed, true);
  });

  it('3. ScreenPrivacyFilter blocks password managers, excluded apps, and enforces Private mode', () => {
    const priv = new ScreenPrivacyFilter({
      mode: 'app',
      targetApp: 'Notepad',
      excludedApps: ['Signal'],
    });
    assert.equal(priv.checkApp('1Password.exe').allowed, false);
    assert.equal(priv.checkApp('Signal.exe').allowed, false);
    assert.equal(priv.checkApp('Chrome.exe').allowed, false);
    assert.equal(priv.checkApp('Notepad.exe').allowed, true);
  });

  it('4. ScreenCapturer pushes change-gated frames into FrameRing and skips blocked apps', async () => {
    const source = new FakeFrameSource([
      { width: 1280, height: 720, jpegBytes: Buffer.alloc(128, 1), activeApp: 'Notepad' },
      { width: 1280, height: 720, jpegBytes: Buffer.alloc(128, 1), activeApp: 'Notepad' }, // identical -> skipped
      { width: 1280, height: 720, jpegBytes: Buffer.alloc(128, 50), activeApp: 'Bitwarden.exe' }, // blocked
      { width: 1280, height: 720, jpegBytes: Buffer.alloc(128, 99), activeApp: 'Notepad' }, // kept
    ]);
    const cap = new ScreenCapturer(source);
    assert.ok(await cap.captureOnce(1000));
    assert.equal(await cap.captureOnce(1200), null);
    assert.equal(await cap.captureOnce(1400), null);
    const f2 = await cap.captureOnce(1600);
    assert.ok(f2);
    assert.equal(cap.ring.size(), 2);
    assert.equal(cap.ring.latest()?.seq, 2);
  });

  it('5. DisplayManager computes multi-monitor virtual desktop bounds', () => {
    const dm = new DisplayManager();
    const bounds = dm.computeVirtualBounds([
      { id: 1, name: 'Left', originX: -1920, originY: 0, widthPx: 1920, heightPx: 1080, scale: 1, isPrimary: false },
      { id: 2, name: 'Primary', originX: 0, originY: 0, widthPx: 2560, heightPx: 1440, scale: 1.5, isPrimary: true },
    ]);
    assert.deepEqual(bounds, { left: -1920, top: 0, width: 4480, height: 1440 });
  });

  it('6. WindowsUiaInspector masks password fields and detects stale/moved targets on recheck', async () => {
    let shift = 0;
    const uia = new WindowsUiaInspector(async () => [
      { id: 1, role: 'ControlType.Button', title: 'Apply', bounds: [100 + shift, 200, 80, 30], enabled: true },
      { id: 2, role: 'ControlType.Edit', title: 'Master Password', isPassword: true, bounds: [10, 10, 200, 30] },
    ]);

    const tbl = await uia.snapshot();
    assert.equal(tbl.get(2)?.title, 'Password Field');
    const okCheck = await uia.recheckElement(tbl.get(1));
    assert.equal(okCheck.valid, true);

    shift = 200; // element moved!
    const staleCheck = await uia.recheckElement(tbl.get(1));
    assert.equal(staleCheck.valid, false);
    assert.ok(staleCheck.reason?.includes('stale_target'));
  });
});
