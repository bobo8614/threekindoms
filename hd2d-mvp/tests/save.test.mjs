// Records (core/game.js save/load): a slot that no longer reads loads the record it held before, an empty slot
// stays empty, and a record from a newer release is refused. Rules only, in Node, over an in-memory localStorage.
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../src/core/game.js';
G.setData(JSON.parse(readFileSync(new URL('../data/game-data.json', import.meta.url))));

const store = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); },
} });
beforeEach(() => store.clear());
const KEY = 'haou-hd2d-save';

test('a record saves and loads, stamped with the current layout version', () => {
  const g = G.newGame(4, 1, 1); g.year = 195;
  assert.ok(G.save(g, 3));
  const r = G.load(3);
  assert.equal(r.year, 195); assert.equal(r.slot, 3); assert.equal(r.version, G.SAVE_VERSION);
  assert.equal(G.restored(r), false);
});

test('a slot cut off mid-write loads the record it held before, and says so', () => {
  const g = G.newGame(4, 1, 1); g.year = 190; G.save(g, 2);
  g.year = 191; G.save(g, 2);
  store.set(`${KEY}:2`, store.get(`${KEY}:2`).slice(0, 5000)); // the newest write, truncated
  const r = G.load(2);
  assert.equal(r?.year, 190, 'the record before the last write');
  assert.equal(G.restored(r), true);
});

test('a record that parses but is not a game falls back too; one with no backup reads as empty', () => {
  const g = G.newGame(4, 1, 1); G.save(g, 4); G.save(g, 4);
  store.set(`${KEY}:4`, JSON.stringify({ version: 1, cities: [] }));
  assert.ok(G.load(4), 'the backup');
  store.set(`${KEY}:5`, '{');
  assert.equal(G.load(5), null);
});

test('a broken record never becomes the backup', () => {
  const g = G.newGame(4, 1, 1); g.year = 192; G.save(g, 6);
  g.year = 193; G.save(g, 6);
  store.set(`${KEY}:6`, 'garbage');
  g.year = 194; G.save(g, 6); // writing over the broken 193 keeps 192 as the backup
  store.set(`${KEY}:6`, 'garbage');
  assert.equal(G.load(6).year, 192);
});

test('an empty slot is not brought back from its backup', () => {
  store.set(`${KEY}:7:bak`, JSON.stringify(G.newGame(4, 1, 1)));
  assert.equal(G.load(7), null);
});

test('a record from a newer release is refused, not misread', () => {
  const g = G.newGame(4, 1, 1);
  store.set(`${KEY}:1`, JSON.stringify({ ...g, version: G.SAVE_VERSION + 1 }));
  assert.equal(G.load(1), null);
});

test('a record from before version stamps loads as version 1', () => {
  const g = G.newGame(4, 1, 1); delete g.version;
  store.set(`${KEY}:1`, JSON.stringify(g));
  assert.equal(G.load(1)?.version, G.SAVE_VERSION);
});

// Version 2 (the data went over to symbols, locales/): an officer's 兵种 is 'plain' / 'mountain' / 'water'. A record written
// before holds 平 / 山 / 水; it loads with the symbols, everything else as it was, from a slot, its backup, the quick record or
// the phone's 自动续玩.
const ZH_ARMY = { plain: '平', mountain: '山', water: '水' };
const v1 = (g) => ({ ...structuredClone(g), version: 1, officers: g.officers.map((o) => ({ ...o, army: ZH_ARMY[o.army] })) });
test('a version-1 record loads with the 兵种 as symbols (山 → mountain), nothing else changed', () => {
  assert.equal(G.SAVE_VERSION, 2);
  const g = G.newGame(4, 1, 1); g.year = 196; g.officers[0].army = 'mountain'; g.officers[1].army = 'water'; g.officers[2].army = 'plain';
  const old = v1(g);
  assert.deepEqual(old.officers.slice(0, 3).map((o) => o.army), ['山', '水', '平']);
  store.set(`${KEY}:1`, JSON.stringify(old));
  const r = G.load(1);
  assert.ok(r, 'it loads');
  assert.deepEqual(r.officers.slice(0, 3).map((o) => o.army), ['mountain', 'water', 'plain']);
  assert.deepEqual(r.officers, g.officers, 'every officer as he was saved');
  const { slot, version, ...rest } = r, { version: v0, ...was } = g;
  assert.equal(version, G.SAVE_VERSION); assert.deepEqual(rest, was);
  // Saved again, it is a version-2 record.
  G.save(r, 2);
  const back = JSON.parse(store.get(`${KEY}:2`));
  assert.equal(back.version, 2); assert.equal(back.officers[0].army, 'mountain');
  // Unstamped records are version 1 too.
  const bare = v1(g); delete bare.version;
  store.set(`${KEY}:3`, JSON.stringify(bare));
  assert.equal(G.load(3)?.officers[0].army, 'mountain');
});
test('a version-1 record migrates on every path in: its slot\'s backup, the quick record, 自动续玩, the editor\'s upgrade', () => {
  const g = G.newGame(4, 1, 1), old = JSON.stringify(v1(g));
  store.set(`${KEY}:5`, 'garbage'); store.set(`${KEY}:5:bak`, old);
  const b = G.load(5);
  assert.equal(G.restored(b), true); assert.equal(b.officers[0].army, 'mountain');
  store.set(`${KEY}:quick`, old);
  assert.equal(G.loadQuick()?.officers[0].army, 'mountain');
  store.set(`${KEY}:auto`, old);
  assert.equal(G.loadAuto()?.officers[0].army, 'mountain');
  assert.equal(G.upgrade(JSON.parse(old))?.officers[0].army, 'mountain');
  // A record already holding the symbols is left as it is (the migration may meet one half-written by hand).
  const odd = v1(g); odd.officers[0].army = 'mountain';
  assert.equal(G.upgrade(odd).officers[0].army, 'mountain');
});
