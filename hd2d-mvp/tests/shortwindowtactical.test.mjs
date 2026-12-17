// 白兵 in a short window on a computer (D217, CarlCarlXie@bilibili: 底部的框一直挡着最下面的兵). Up to 1100 px wide the console
// wrapped to three rows whatever the height: at 854×480 it and the cards left the field some 70 px, the camera was already as
// far back as it goes, and the console stood over the last row of squads. src/ui.css closes both up in a short window.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from './game.mjs';

let game;
before(async () => { game = await startGame({ width: 1280, height: 720 }); });
after(() => game?.close());

const measure = (page) => page.evaluate(() => {
  const all = (s) => [...document.querySelectorAll(s)].map((e) => e.getBoundingClientRect()).filter((b) => b.width && b.height).map((b) => ({ l: b.left, t: b.top, r: b.right, b: b.bottom }));
  const tags = all('.tk .sb').map((b) => ({ ...b, t: (b.t + b.b) / 2 - 10, b: (b.t + b.b) / 2 + 10 })), // the troop chip beside the bar is 17 px high, and ringed
     [con] = all('.tq-console'), cards = all('.tq-card'), round = all('.tq-round');
  const hit = (a, b) => a.l < b.r && a.r > b.l && a.t < b.b && a.b > b.t;
  return { n: tags.length, live: window.__tq.live.length, con, cards, low: Math.max(...tags.map((x) => x.b)), y: tags.map((x) => Math.round(x.t)).join(),
    underConsole: tags.filter((x) => hit(x, con)).length, underCards: tags.filter((x) => [...cards, ...round].some((c) => hit(x, c))).length,
    off: tags.filter((x) => x.l < 0 || x.t < 0 || x.r > innerWidth || x.b > innerHeight).length,
    conOff: [...document.querySelectorAll('.tq-console button')].filter((e) => { const b = e.getBoundingClientRect(); return b.width && (b.left < 0 || b.right > innerWidth || b.bottom > innerHeight); }).length };
});
// the camera eases to its new framing: measured once the tags have stood still for a while
async function settled(page) {
  await page.waitForTimeout(600);
  for (let last = null, still = 0, i = 0; i < 60; i++) {
    const m = await measure(page);
    still = m.y === last ? still + 1 : 0; last = m.y;
    if (still >= 4) return m;
    await page.waitForTimeout(200);
  }
  throw new Error('the camera never came to rest');
}

for (const lang of ['', '&lang=en']) test(`白兵${lang && ' in English'}: no squad stands under the console or the cards in a short window`, async () => {
  const page = await game.open(lang);
  try {
    await skipIntro(page);
    await page.evaluate(() => { window.__game.debug.quickTactical(51, 38, 5, { human: 'a' }); });
    await page.waitForSelector('.tq-formation, .tq-start', { timeout: 60000 });
    if (await page.locator('.tq-formation').count()) { await page.locator('.tq-form').first().click(); await page.locator('.tq-deploy:not(.arming)').click(); }
    // measured before 开始交战: the lines stand still, every squad on the field
    await page.waitForSelector('.tq-start button:not(.arming)', { timeout: 30000 });
    for (const [w, h] of [[1280, 720], [1024, 600], [1024, 576], [854, 480], [800, 450], [1280, 720]]) {
      await page.setViewportSize({ width: w, height: h });
      const m = await settled(page), at = `${w}×${h}: ${JSON.stringify(m)}`;
      assert.equal(m.n, m.live, `every squad keeps its tag, ${at}`);
      assert.ok(m.n >= 15, at);
      assert.deepEqual([m.underConsole, m.underCards, m.off, m.conOff], [0, 0, 0, 0], `under the console, under the cards, off the screen, buttons off the screen, ${at}`);
      // an order takes its click
      for (const i of [1, 0]) {
        const b = page.locator('.tq-row[data-kind="inf"] .tq-cmd').nth(i);
        await b.click({ timeout: 5000 });
        assert.match(await b.getAttribute('class'), /\bon\b/, `order ${i} is given, ${at}`);
      }
    }
    assert.deepEqual(page.errors, []);
  } finally { await page.context().close(); }
});
