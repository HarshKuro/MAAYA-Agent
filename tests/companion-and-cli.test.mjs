import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { MaayaCore } from '../packages/core/dist/index.js';
import { DemoModelAdapter } from '../packages/models/dist/index.js';
import {
  OsCredentialStore,
  OnboardingWizard,
  WindowsCompanionController,
  MaayaBrainBridge,
} from '../packages/companion/dist/index.js';

describe('@maaya/companion & CLI — Onboarding, Companion UI, Brain Bridge & End-to-End CLI', () => {
  it('1. OsCredentialStore stores, retrieves, lists names (never secrets), and deletes secrets', async () => {
    const store = new OsCredentialStore({ useNativeOs: false });
    await store.setSecret('GEMINI_API_KEY', 'secret-123');
    assert.equal(await store.getSecret('GEMINI_API_KEY'), 'secret-123');
    assert.deepEqual(store.listStoredKeyNames(), ['GEMINI_API_KEY']);
    await store.deleteSecret('GEMINI_API_KEY');
    assert.equal(await store.getSecret('GEMINI_API_KEY'), null);
  });

  it('2. OnboardingWizard runs keyless demo dry-run and verifies completion', async () => {
    const wiz = new OnboardingWizard();
    const res = await wiz.run({ modelSpec: 'demo', consentGranted: true });
    assert.equal(res.completed, true);
    assert.equal(res.dryRunPassed, true);
    assert.equal(res.selectedModel, 'demo:demo-scripted-v1');
  });

  it('3. WindowsCompanionController flies to multi-monitor target, defaults confirm timeout to NO, and halts on Stop', async () => {
    const comp = new WindowsCompanionController({
      displays: [
        { id: 1, name: 'Left', originX: -1920, originY: 0, widthPx: 1920, heightPx: 1080, scale: 1, isPrimary: false },
        { id: 2, name: 'Primary', originX: 0, originY: 0, widthPx: 1920, heightPx: 1080, scale: 1.5, isPrimary: true },
      ],
    });
    const pos = comp.flyToTarget(-500, 300, 'Second Monitor Target');
    assert.equal(pos.displayId, 1);
    assert.equal(pos.x, -500);

    // Countdown confirm timeout -> NO
    const timedOut = await comp.requestCountdownConfirm('Delete file?', 30);
    assert.equal(timedOut, false);
    assert.equal(comp.state, 'idle');

    // Explicit approval
    const p = comp.requestCountdownConfirm('Send email?', 5000);
    assert.equal(comp.replyConfirm(true), true);
    assert.equal(await p, true);

    assert.equal(comp.toggleMute(), true);
    comp.stopAll();
    assert.equal(comp.killswitch.isHalted(), true);
  });

  it('4. MaayaBrainBridge enforces work/personal mode separation and updates spoken commitments', async () => {
    const core = new MaayaCore({ modelProvider: new DemoModelAdapter() });
    const bridge = new MaayaBrainBridge({ core });
    bridge.addCommitment('Acme', 'Thursday');
    assert.equal(bridge.getCommitments('work').length, 1);
    assert.equal(bridge.getCommitments('personal').length, 0); // Work never leaks!

    const out = await bridge.handleSpokenTurn('actually update Acme to Friday and open Notepad', 's1', 'work');
    assert.equal(out.commitmentUpdated, 'Acme -> Friday');
    assert.equal(out.actionDispatched?.ok, true);
    assert.equal(bridge.isQuietHour(23), true);
    assert.equal(bridge.isQuietHour(14), false);
  });

  it('5. All 3 original SVG branding directions exist', () => {
    assert.equal(existsSync('assets/branding/maaya-logo-orbital.svg'), true);
    assert.equal(existsSync('assets/branding/maaya-logo-prism.svg'), true);
    assert.equal(existsSync('assets/branding/maaya-logo-monogram.svg'), true);
  });

  it('6. Real MAAYA CLI runs `maaya run --provider demo --text "scroll down"` and `maaya bench capture`', () => {
    const outRun = execFileSync(process.execPath, ['apps/cli/dist/index.js', 'run', '--provider', 'demo', '--text', 'scroll down'], {
      encoding: 'utf8',
    });
    assert.ok(outRun.includes('mode=dry-run'));
    assert.ok(outRun.includes('ok=true'));

    const outBench = execFileSync(process.execPath, ['apps/cli/dist/index.js', 'bench', 'capture', '-n', '5'], {
      encoding: 'utf8',
    });
    assert.ok(outBench.includes('"suite": "capture"'));

    const outSetup = execFileSync(process.execPath, ['apps/cli/dist/index.js', 'setup', '--model', 'demo'], {
      encoding: 'utf8',
    });
    assert.ok(outSetup.includes('"dryRunPassed": true'));
  });
});
