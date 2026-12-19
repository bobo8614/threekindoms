// A foldable folded or opened with the game running (after D218): the phone's layout or the desktop's is chosen once, as the page loads
// (src/phone.js PHONE), so a game started on the inner screen kept the desktop's on the outer one, 880×360, where a 白兵 could hardly be
// played. A bar now offers to load the page again in the layout that fits. The player chooses; the game goes on exactly where it stood;
// and it is offered only where it can be put down whole (the player's idle turn), never in a 白兵.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign, skipIntro, closeMessages } from './game.mjs';

let game;
before(async () => { game = await startGame({ width: 829, height: 690 }); });
after(() => game?.close());

const IN = [829, 690], OUT = [880, 360];
const ua = 'Mozilla/5.0 (Linux; Android 14; SM-F946B) AppleWebKit/537.36 Chrome/131 Safari/537.36';
// screen.* follows the fold; kept in sessionStorage so that it holds over the reload, as the device's does.
async function open([w, h], { touch = true } = {}) {
  const page = await game.open('', { setup: (ctx) => ctx.addInitScript(({ ua, w, h, touch }) => {
    const at = () => JSON.parse(sessionStorage.getItem('test-screen') || JSON.stringify([w, h]));
    Object.defineProperty(screen, 'width', { configurable: true, get: () => at()[0] });
    Object.defineProperty(screen, 'height', { configurable: true, get: () => at()[1] });
    if (!touch) return;
    Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua });
    const match = window.matchMedia.bind(window), pointers = { '(pointer: coarse)': true, '(any-pointer: coarse)': true, '(any-pointer: fine)': false };
    window.matchMedia = (q) => Object.hasOwn(pointers, q) ? { matches: pointers[q] } : match(q);
  }, { ua, w, h, touch }) });
  await page.setViewportSize({ width: w, height: h });
  return page;
}
const fold = async (page, [w, h]) => { await page.evaluate((s) => sessionStorage.setItem('test-screen', JSON.stringify(s)), [w, h]); await page.setViewportSize({ width: w, height: h }); };
const bar = (page) => page.locator('.relayout');
const phone = (page) => page.evaluate(() => document.body.classList.contains('phone'));
// The bar's buttons that a thumb could not press: off the screen, too low, or under something else.
const blocked = (page) => bar(page).evaluate((e) => [...e.querySelectorAll('button')].map((b) => {
  const q = b.getBoundingClientRect(), hit = document.elementFromPoint((q.left + q.right) / 2, (q.top + q.bottom) / 2);
  return { b: b.textContent, box: [q.left, q.top, q.right, q.bottom].map(Math.round), win: [innerWidth, innerHeight], hit: hit && `${hit.tagName}.${hit.className}`, ok: q.left >= 0 && q.right <= innerWidth && q.bottom <= innerHeight && q.height >= 40 && b.contains(hit) };
}).filter((r) => !r.ok));
const reloadBy = async (page) => { await Promise.all([page.waitForEvent('load'), bar(page).locator('.btn.primary').click()]); await page.waitForFunction(() => window.__game?.debug, null, { timeout: 60000 }); };
const absent = async (page, why) => { await page.waitForTimeout(1500); assert.equal(await bar(page).count(), 0, why); };

test('战略地图: folded, the game is offered the phone layout and goes on where it stood; opened again, the desktop layout', async () => {
  const page = await open(IN);
  try {
    await newCampaign(page);
    assert.equal(await phone(page), false);
    await absent(page, 'nothing is asked while the layout fits');
    const state = () => page.evaluate(() => { const { g } = window.__game; return { year: g.year, month: g.month, books: g.books, slot: g.slot ?? null, player: g.player, gold: g.cities.map((c) => c.gold), officers: g.officers.map((o) => [o.hp, o.soldiers, o.loyalty]) }; });
    await page.evaluate(() => { const { g, debug } = window.__game; g.books -= 1; g.cities[g.factions[g.player].city].gold = 1234; debug.hud(); });
    const was = await state();
    for (const [to, want] of [[OUT, true], [IN, false]]) {
      await fold(page, to);
      await bar(page).waitFor({ timeout: 5000 });
      assert.deepEqual(await blocked(page), [], 'its buttons are on the screen, on top and a thumb\'s height');
      await reloadBy(page);
      await page.waitForFunction(() => window.__game.mode === 'strategy' && window.__game.g && !document.querySelector('#fade.on'), null, { timeout: 30000 });
      assert.equal(await phone(page), want);
      assert.deepEqual(await state(), was, 'the same game, no 命令书 spent');
      assert.deepEqual(await page.evaluate(() => [window.__game.G.saves().filter(Boolean).length, !!window.__game.G.loadAuto()]), [0, false], 'no record is made or left behind');
      await absent(page, 'it is not asked again');
    }
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

test('in English, in a short window, the bar stands clear of a top bar wrapped to two rows', async () => {
  const page = await open(IN);
  try {
    await newCampaign(page);
    await page.evaluate(() => { const u = new URL(location.href); u.searchParams.set('lang', 'en'); window.__game.G.saveAuto(window.__game.g); sessionStorage.setItem('hd2d-relayout', 'auto'); location.replace(u.href); });
    await page.waitForURL(/lang=en/);
    await page.waitForFunction(() => window.__game?.g && window.__game.mode === 'strategy' && !document.querySelector('#fade.on'), null, { timeout: 60000 });
    for (const size of [[780, 340], OUT]) {
      await fold(page, IN); await page.waitForTimeout(900);
      await fold(page, size); await bar(page).waitFor({ timeout: 5000 }); await page.waitForTimeout(400);
      assert.deepEqual(await blocked(page), []);
      const gap = await page.evaluate(() => document.querySelector('.relayout').getBoundingClientRect().top - document.querySelector('.topbar').getBoundingClientRect().bottom);
      assert.ok(gap >= 4, `${size}: ${gap}px under the top bar`);
    }
    if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  } finally { await page.context().close(); }
});

test('先不用 holds until the screen changes again, and the bar goes by itself when the old screen is back', async () => {
  const page = await open(IN);
  try {
    await newCampaign(page);
    await fold(page, OUT); await bar(page).waitFor({ timeout: 5000 });
    await fold(page, IN); await bar(page).waitFor({ state: 'detached', timeout: 5000 });
    await fold(page, OUT); await bar(page).waitFor({ timeout: 5000 });
    await bar(page).locator('.btn:not(.primary)').click();
    await absent(page, 'put away');
    await fold(page, IN); await page.waitForTimeout(900);
    await fold(page, OUT); await bar(page).waitFor({ timeout: 5000 });
    // a window over the map (a modal) is not talked over
    await page.evaluate(() => { const d = document.createElement('div'); d.id = 'probe'; document.querySelector('#ui-top').append(d); });
    await bar(page).waitFor({ state: 'detached', timeout: 5000 });
    await page.evaluate(() => document.querySelector('#probe').remove());
    await bar(page).waitFor({ timeout: 5000 });
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

test('战场: the battle goes on from the same day, men and places; none is offered while deploying or in a 白兵', async () => {
  const page = await open(IN);
  try {
    await newCampaign(page);
    await page.evaluate(() => {
      const { g, G, debug } = window.__game, home = g.factions[g.player].city;
      const to = G.roads(home).map((c) => g.cities[c]).filter((c) => c.faction !== g.player && c.faction !== G.NONE && c.officers.length)[0];
      for (const id of [...g.cities[home].officers, ...to.officers]) g.officers[id].soldiers ||= 500;
      const ids = g.cities[home].officers.slice(0, 3);
      debug.fieldWar(debug.setupWar(g, { from: home, to: to.id, ids, commander: ids[0], gold: 100, rice: 400 }), 'att');
    });
    await page.waitForFunction(() => window.__game.war?.st?.deploying && document.body.dataset.screen === 'war', null, { timeout: 30000 });
    await page.waitForTimeout(2500);
    await fold(page, OUT);
    await absent(page, 'deploying: the battle cannot be put down yet');
    const stop = closeMessages(page);
    try {
      await page.evaluate(() => window.__game.war.finishDeploy());
      await bar(page).waitFor({ timeout: 30000 });
    } finally { stop(); }
    const state = () => page.evaluate(() => { const f = window.__game.war.field; return { day: f.day, units: f.units.map((u) => [u.id, u.side, u.x, u.y, u.gone ?? null]), men: f.units.map((u) => window.__game.g.officers[u.id].soldiers) }; });
    const was = await state();
    await reloadBy(page);
    await page.waitForFunction(() => document.body.dataset.screen === 'war' && window.__game.war?.myTurn && !document.querySelector('#fade.on'), null, { timeout: 30000 });
    assert.equal(await phone(page), true);
    assert.deepEqual(await state(), was);
    assert.equal(await page.evaluate(() => localStorage.getItem('haou-hd2d-suspend')), null, 'the suspension is taken up once, not left');
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});

test('白兵, and a computer\'s window: nothing is offered', async () => {
  const page = await open(IN);
  try {
    await skipIntro(page);
    await page.evaluate(() => { window.__game.debug.quickTactical(51, 38, 5, { human: 'a' }); });
    await page.waitForSelector('.tq-formation, .tq-start', { timeout: 60000 });
    await fold(page, OUT);
    await absent(page, 'a 白兵 cannot be put down');
  } finally { await page.context().close(); }
  const pc = await open([1280, 800], { touch: false });
  try {
    await newCampaign(pc);
    await fold(pc, [900, 480]);
    await absent(pc, 'a computer: the window is small, the layout stays the desktop\'s');
  } finally { await pc.context().close(); }
});

test('on the title a fold is answered too, and lands on the title', async () => {
  const page = await open(OUT);
  try {
    await skipIntro(page);
    assert.equal(await phone(page), true);
    await fold(page, IN); await bar(page).waitFor({ timeout: 8000 });
    await reloadBy(page);
    assert.deepEqual([await phone(page), await page.evaluate(() => window.__game.mode)], [false, 'title']);
  } finally { await page.context().close(); }
});
