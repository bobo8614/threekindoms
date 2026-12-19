// The HUD and the scenes go by the room there is, not by the window sizes someone tried (D218 and the cases before it: D47, D214, D217).
// Breakpoints in px had left gaps between them: at 829×600 a 白兵 board was 739 px wide and at 829×620, 20 px taller, 462. So these
// tests hold what must be true at any size, over a close sweep of squarish windows (a foldable's inner screen, a tablet, a split screen)
// and both sides of every breakpoint in src/ui.css that moves these panels: more room never makes the field smaller, no control lies
// under another panel, and no haze comes over the men as the camera backs off.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro, newCampaign, closeMessages } from './game.mjs';

let game;
before(async () => { game = await startGame({ width: 1280, height: 800 }); });
after(() => game?.close());
const size = async (page, width, height, wait = 120) => { await page.setViewportSize({ width, height }); await page.waitForTimeout(wait); };
const range = (a, b, step) => Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step);

async function melee(query) {
  const page = await game.open(query);
  await skipIntro(page);
  await page.evaluate(() => { window.__game.debug.quickTactical(51, 38, 5, { human: 'a' }); });
  await page.waitForSelector('.tq-formation, .tq-start', { timeout: 60000 });
  if (await page.locator('.tq-formation').count()) { await page.locator('.tq-form').first().click(); await page.locator('.tq-deploy:not(.arming)').click(); }
  await page.waitForSelector('.tq-start button:not(.arming)', { timeout: 30000 });
  await page.waitForTimeout(900); // the console has risen in
  return page;
}
// The height the board can use: what the cards and the console leave, up to what it fills at this width (about half of it).
const room = (page) => page.evaluate(() => {
  const R = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((r) => r.width);
  const con = R('.tq-console')[0], ask = R('.tq-start')[0], band = con.top - R('.tq-top')[0].bottom;
  const off = [...document.querySelectorAll('.tq-console button, .tq-start button')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width) return false;
    const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2); return r.left < 0 || r.right > innerWidth || r.bottom > innerHeight || !(hit && e.contains(hit)); }).map((e) => e.textContent);
  return { use: Math.round(Math.min(band, innerWidth / 2)), band: Math.round(band), ask: Math.round(ask.height), off, low: Math.min(...R('.tq-console button').map((r) => Math.round(r.height))) };
});

for (const [query, name] of [['&phone=0&touch', 'touch'], ['', 'mouse'], ['&lang=en', 'English']]) test(`白兵 (${name}): a larger window never leaves the board less room`, async () => {
  const page = await melee(query);
  try {
    for (const w of [690, 720, 829, 884, 960, 1024, 1100]) {
      let last = 0, at = '';
      for (const h of range(560, 860, 20)) {
        await size(page, w, h, 40);
        const m = await room(page), here = `${w}×${h} ${JSON.stringify(m)}`;
        assert.ok(m.use >= last - 2, `${here} after ${at}`);
        assert.deepEqual(m.off, [], `every button is on the screen and takes its tap, ${here}`);
        if (name === 'touch') assert.ok(m.low >= 40 || m.use >= w / 2 - 2, `closed up, a button is still a thumb's height, ${here}`);
        last = m.use; at = here;
      }
    }
    for (const h of [620, 690, 768]) {
      let last = 0, at = '';
      for (const w of range(690, 1090, 25)) {
        await size(page, w, h, 40);
        const m = await room(page), here = `${w}×${h} ${JSON.stringify(m)}`;
        assert.ok(m.use >= last - 2, `${here} after ${at}`);
        last = m.use; at = here;
      }
    }
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

// Every button of the war HUD, by the point in its middle; and the panels that must not lie over each other.
const warHud = (page) => page.evaluate(() => {
  const seen = (e) => { const r = e.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(e).visibility !== 'hidden' ? r : null; };
  const bad = [];
  for (const e of document.querySelectorAll('.wardock button, .sysbtns > button, .unitpanel .acts button, .deploybtn button, .warroster .wr-head, .warbar button')) {
    const r = seen(e); if (!r) continue;
    const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) bad.push(`off: ${e.textContent}`);
    else if (!hit || !(e.contains(hit) || hit.contains(e))) bad.push(`covered: ${e.textContent} by ${hit?.className}`);
  }
  const ps = ['.warbar', '.sysbtns', '.unitpanel:not(.compare)', '.wardock', '.deploybtn', '.warroster'].map((s) => [s, document.querySelector(s)]).filter(([, e]) => e && seen(e)).map(([s, e]) => [s, seen(e)]);
  for (let i = 0; i < ps.length; i++) for (let j = i + 1; j < ps.length; j++) {
    const [a, x] = ps[i], [b, y] = ps[j];
    if (Math.min(x.right, y.right) - Math.max(x.left, y.left) > 2 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 2) bad.push(`${a} over ${b}`);
  }
  const box = window.__game.war.flatDebug?.().box, bar = document.querySelector('.warbar').getBoundingClientRect();
  if (box && box.y < bar.bottom - 8) bad.push(`the board starts at ${Math.round(box.y)}, under the bar (${Math.round(bar.bottom)})`);
  const tab = document.querySelector('.warroster.shut');
  if (tab && seen(tab)) { const t = seen(tab); for (const p of window.__game.war.flatDebug?.().plates ?? []) if (p.x < t.right - 2 && p.x + p.w > t.left + 2 && p.y < t.bottom - 2 && p.y + p.h > t.top + 2) bad.push(`the roster's tab over the plaque of ${p.id}`); }
  return bad;
});
for (const q of ['low', 'high']) test(`the war map (${q === 'low' ? 'flat' : '3D'}): no control lies under another panel, deploying or with a general chosen`, async () => {
  const page = await game.open('&phone=0&touch', { setup: (ctx) => ctx.addInitScript((q) => localStorage.setItem('hd2d-quality', q), q) });
  try {
    await newCampaign(page);
    await page.evaluate(() => {
      const { g, G, debug } = window.__game, home = g.factions[g.player].city;
      const to = G.roads(home).map((c) => g.cities[c]).filter((c) => c.faction !== g.player && c.faction !== G.NONE && c.officers.length)[0];
      for (const id of [...g.cities[home].officers, ...to.officers]) g.officers[id].soldiers ||= 500;
      const ids = g.cities[home].officers.slice(0, 3);
      debug.fieldWar(debug.setupWar(g, { from: home, to: to.id, ids, commander: ids[0], gold: 100, rice: 400 }), 'att');
    });
    await page.waitForFunction(() => window.__game.war?.finishDeploy && document.body.dataset.screen === 'war', null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    assert.equal(await page.evaluate(() => !!window.__game.war.flat), q === 'low');
    const sizes = [[690, 690], [720, 640], [829, 620], [829, 690], [884, 768], [899, 700], [900, 700], [901, 700], [960, 640], [1024, 768], [1099, 700], [1100, 700], [1101, 700], [1199, 760], [1200, 760], [1201, 760], [1280, 800]];
    const sweep = async (when) => { const bad = []; for (const [w, h] of sizes) { await size(page, w, h, 700); for (const b of await warHud(page)) bad.push(`${when} ${w}×${h} ${b}`); } assert.deepEqual(bad, []); };
    await sweep('deploying');
    const stop = closeMessages(page);
    try {
      await page.evaluate(() => window.__game.war.finishDeploy());
      await page.waitForFunction(() => { const f = window.__game.war.field; return f.turn === f.human && !document.querySelector('.banner, .panel.msg'); }, null, { timeout: 30000 });
    } finally { stop(); }
    await page.evaluate(() => { const w = window.__game.war, u = w.field.alive.find((x) => x.side === w.field.human); return w.clickCell(u.x, u.y); });
    await page.waitForFunction(() => window.__game.war.st.sel);
    await sweep('chosen');
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

test('单挑: the haze goes back with the camera in a squarish window', async () => {
  const page = await melee('');
  try {
    await page.locator('.tq-start button').first().click();
    await page.evaluate(() => { window.__tq.startDuel('a'); });
    await page.waitForSelector('.tq-duel-acts', { timeout: 60000 });
    for (const [w, h] of [[1280, 720], [829, 690], [690, 690], [690, 829]]) {
      await size(page, w, h, 1500);
      const m = await page.evaluate(() => { const v = window.__game.debug.duelView, f = v.scene.fog; v.camera.updateMatrixWorld();
        return { depth: -v.focusPoint().clone().applyMatrix4(v.camera.matrixWorldInverse).z, near: f.near, far: f.far }; });
      assert.ok(m.depth <= m.near, `the two generals stand clear of it, ${w}×${h} ${JSON.stringify(m)}`);
      if (w === 1280) assert.deepEqual([m.near, m.far], [24, 75], 'the 16:9 framing keeps its haze');
    }
  } finally { await page.context().close(); }
});
