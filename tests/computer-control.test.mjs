import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { PermissionEngine } from '../packages/security/dist/index.js';
import {
  parseLine,
  ComputerController,
  DryRunBackend,
  GuideOverlayRenderer,
  ActionVerifier,
  frameToDesktop,
  normalizeWin32Absolute,
  ElementTable,
} from '../packages/computer/dist/index.js';

describe('@maaya/computer — Controller, 4 Control Modes, Overlay & Verification', () => {
  it('1. Coordinate mapping & Win32 absolute normalization', () => {
    const pt = frameToDesktop(640, 360, {
      frameWidth: 1280,
      frameHeight: 720,
      virtualLeft: 0,
      virtualTop: 0,
      virtualWidth: 1920,
      virtualHeight: 1080,
    });
    assert.deepEqual(pt, { x: 960, y: 540 });
    const abs = normalizeWin32Absolute(960, 540, 0, 0, 1920, 1080);
    assert.ok(abs.dx > 32000 && abs.dx < 33000);
    assert.ok(abs.dy > 32000 && abs.dy < 33000);
  });

  it('2. Default mode is dry-run and records commands without injecting OS events', async () => {
    const ctrl = new ComputerController();
    assert.equal(ctrl.mode, 'dry-run');
    const cmd = parseLine('click 100 200');
    assert.ok(cmd && cmd.kind === 'command');
    const res = await ctrl.dispatch(cmd);
    assert.equal(res.outcome.ok, true);
    assert.equal(res.outcome.observedVia, 'dry-run');
    assert.equal(ctrl.dryRunBackend.recorded.length, 1);
  });

  it('3. Guide mode allows drawings/point and strictly refuses all mutating clicks/types/open', async () => {
    const ctrl = new ComputerController({ mode: 'guide' });
    const drawCmd = parseLine('circle 200 300 40 "Here" color=cyan');
    assert.ok(drawCmd && drawCmd.kind === 'command');
    const drawRes = await ctrl.dispatch(drawCmd);
    assert.equal(drawRes.outcome.ok, true);
    assert.equal(drawRes.outcome.observedVia, 'overlay');
    assert.equal(ctrl.overlay.list().length, 1);

    for (const line of ['click 10 10', 'type "hi"', 'open "Notepad"', 'press control+c']) {
      const c = parseLine(line);
      assert.ok(c && c.kind === 'command');
      const r = await ctrl.dispatch(c);
      assert.equal(r.outcome.ok, false);
      assert.equal(r.outcome.error, 'mode_refused');
    }
  });

  it('4. Drive mode requires driveConsent and verifies real state delta via ActionVerifier', async () => {
    let calls = 0;
    const verifier = new ActionVerifier(async () => ({
      foregroundApp: calls++ === 0 ? 'Explorer' : 'Notepad',
      frameHash: calls === 1 ? 'hashA' : 'hashB',
      ts: Date.now(),
    }));
    const fakeLive = new DryRunBackend();
    const ctrlNoConsent = new ComputerController({ mode: 'drive', driveConsent: false, backend: fakeLive });
    const openCmd = parseLine('open "Notepad"');
    assert.ok(openCmd && openCmd.kind === 'command');
    const blocked = await ctrlNoConsent.dispatch(openCmd);
    assert.equal(blocked.outcome.ok, false);

    const ctrl = new ComputerController({ mode: 'drive', driveConsent: true, backend: fakeLive, verifier });
    const res = await ctrl.dispatch(openCmd);
    assert.equal(res.outcome.ok, true);
    assert.equal(res.verification?.verified, true);
    assert.equal(res.verification?.changedApp, true);
  });

  it('5. Overlay blocks drawing over secure password fields and respects draw_paused', () => {
    const overlay = new GuideOverlayRenderer();
    const elements = new ElementTable([
      { id: 1, role: 'ControlType.Edit', title: 'Password', isPassword: true, bounds: [10, 10, 200, 30] },
    ]);
    const cmd = parseLine('box #1 "secret"', { elements });
    assert.ok(cmd && cmd.kind === 'command');
    const res = overlay.apply(cmd);
    assert.equal(res.ok, false);
    assert.equal(res.error, 'draw_secure_field');

    overlay.setPaused(true);
    const c2 = parseLine('circle 50 50 20');
    assert.ok(c2 && c2.kind === 'command');
    assert.equal(overlay.apply(c2).error, 'draw_paused');
  });

  it('6. SafetyHook + PermissionEngine confirmation gates high-risk actions in live mode', async () => {
    let asked = false;
    const perm = new PermissionEngine({
      confirmationHandler: async () => {
        asked = true;
        return false; // user denies
      },
    });
    const ctrl = new ComputerController({
      mode: 'drive',
      driveConsent: true,
      permissionEngine: perm,
      safetyHook: async () => ({ decision: 'confirm', reason: 'Send shortcut requires confirmation' }),
    });
    const cmd = parseLine('press control+return');
    assert.ok(cmd && cmd.kind === 'command');
    const res = await ctrl.dispatch(cmd);
    assert.equal(asked, true);
    assert.equal(res.outcome.ok, false);
    assert.equal(res.outcome.error, 'confirmation_denied');
  });
});
