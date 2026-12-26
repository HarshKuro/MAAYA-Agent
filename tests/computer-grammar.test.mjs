import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeKey,
  parseCombo,
  adaptComboForPlatform,
  toWin32VirtualKey,
  linkError,
  extractInstantLink,
  TypedTextMemory,
  ElementTable,
  parseLine,
  LineParser,
  GUIDE_VERBS,
  MUTATING_VERBS,
  createDrawLimitState,
  checkAndRecordDrawLimit,
  matchInstantCommand,
  isBrowserApp,
} from '../packages/computer/dist/index.js';

describe('@maaya/computer — Command Grammar, Keys, Draw & Instant Commands', () => {
  it('1. Key normalization, combo parsing, platform adaptation & Win32 VK codes', () => {
    assert.equal(normalizeKey('Ctrl'), 'control');
    assert.equal(normalizeKey('ESC'), 'escape');
    assert.equal(normalizeKey('Enter'), 'return');
    assert.deepEqual(parseCombo('ctrl+shift+t'), ['control', 'shift', 't']);
    assert.deepEqual(adaptComboForPlatform(['cmd', 'c'], 'windows'), ['control', 'c']);
    assert.deepEqual(adaptComboForPlatform(['cmd', 'c'], 'macos'), ['cmd', 'c']);
    assert.equal(toWin32VirtualKey('return'), 0x0d);
    assert.equal(toWin32VirtualKey('a'), 0x41);
  });

  it('2. Link validation rejects dangerous schemes and accepts safe URLs/domains', () => {
    assert.ok(linkError('javascript:alert(1)'));
    assert.ok(linkError('file:///C:/Windows/System32'));
    assert.ok(linkError('data:text/html,hi'));
    assert.equal(linkError('Notepad'), null);
    assert.equal(extractInstantLink('github.com/maaya'), 'https://github.com/maaya');
    assert.equal(extractInstantLink('https://example.com'), 'https://example.com');
  });

  it('3. TypedTextMemory remembers non-secret text and skips secrets', () => {
    const mem = new TypedTextMemory(3);
    mem.remember('hello');
    mem.remember('supersecret', true);
    mem.remember('world');
    assert.deepEqual(mem.recent(), ['hello', 'world']);
  });

  it('4. LineParser strips <think> blocks, smart quotes, bullets, and streams incrementally', () => {
    const elements = new ElementTable([
      { id: 12, role: 'ControlType.Button', title: 'Send', bounds: [100, 200, 80, 32] },
    ]);
    const parser = new LineParser(elements);

    const out1 = parser.feed('<think>click 1 1\npress ctrl+q</think>\n- click(120, 340)\n');
    assert.equal(out1.length, 1);
    assert.equal(out1[0].kind, 'command');
    if (out1[0].kind === 'command') {
      assert.equal(out1[0].verb, 'click');
      assert.equal(out1[0].args.x, 120);
      assert.equal(out1[0].args.y, 340);
    }

    const out2 = parser.feed('2. type “hello world”\npress #12\nJust explaining.\n');
    assert.equal(out2.length, 2);
    assert.equal(out2[0].kind, 'command');
    assert.equal(out2[1].kind, 'command');
    if (out2[1].kind === 'command') {
      assert.equal(out2[1].verb, 'el_press');
      assert.equal(out2[1].args.elementId, 12);
    }
    assert.deepEqual(parser.prose, ['Just explaining.']);
  });

  it('5. Drawing verbs, ink prefix, options, and draw limits work per protocol v1', () => {
    const res = parseLine('ink box 10 20 100 50 "Target" @box1 color=cyan keep width=3');
    assert.ok(res && res.kind === 'command');
    assert.equal(res.verb, 'box');
    assert.equal(res.args.options.id, 'box1');
    assert.equal(res.args.options.color, 'cyan');
    assert.equal(res.args.options.keep, true);
    assert.ok(GUIDE_VERBS.has('box'));
    assert.ok(!GUIDE_VERBS.has('click'));
    assert.ok(MUTATING_VERBS.has('click'));

    const state = createDrawLimitState();
    for (let i = 0; i < 12; i++) {
      assert.equal(checkAndRecordDrawLimit(state, 'circle', {}, 1000), null);
    }
    assert.ok(checkAndRecordDrawLimit(state, 'circle', {}, 1000)?.includes('draw_limit'));
  });

  it('6. Instant commands match ~1ms local actions and reject complex tasks', () => {
    const s = matchInstantCommand('please scroll down 4', { pointerX: 500, pointerY: 400 });
    assert.ok(s && s.kind === 'scroll');
    assert.deepEqual(s.lines, ['scroll 500 400 0 480']);

    const rep = matchInstantCommand('a little more', {
      pointerX: 500,
      pointerY: 400,
      lastScroll: { dx: 0, dy: 480, ts: 1000 },
      nowMs: 5000,
    });
    assert.ok(rep && rep.kind === 'repeat');
    assert.deepEqual(rep.lines, ['scroll 500 400 0 240']);

    const op = matchInstantCommand('open Notepad');
    assert.ok(op && op.kind === 'open');
    assert.deepEqual(op.lines, ['open "Notepad"']);

    assert.equal(isBrowserApp('msedge.exe'), true);
    const findInBrowser = matchInstantCommand('find on this page', { activeApp: 'chrome.exe', platform: 'windows' });
    assert.deepEqual(findInBrowser?.lines, ['press control+f']);
    assert.equal(matchInstantCommand('find on this page', { activeApp: 'notepad.exe', platform: 'windows' }), null);

    // Complex task must go to model (returns null)
    assert.equal(matchInstantCommand('open Notepad and write an essay about AI'), null);
    assert.equal(matchInstantCommand('type a reply to Anna'), null);
  });
});
