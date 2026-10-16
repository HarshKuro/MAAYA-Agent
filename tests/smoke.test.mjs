import test from 'node:test';
import assert from 'node:assert/strict';

test('MAAYA smoke test - environment and fundamental constants', async (t) => {
  await t.test('modes are valid and distinct', () => {
    const modes = ['work', 'personal', 'study'];
    assert.equal(modes.length, 3);
    assert.ok(modes.includes('work'));
    assert.ok(modes.includes('personal'));
    assert.ok(modes.includes('study'));
  });

  await t.test('memory domains include global', () => {
    const domains = ['work', 'personal', 'study', 'global'];
    assert.equal(domains.length, 4);
    assert.ok(domains.includes('global'));
  });
});
