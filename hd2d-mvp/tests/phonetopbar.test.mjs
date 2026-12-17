// The phone 战略地图 top bar keeps every figure in view (会吹管的松鼠@bilibili, D88, 2026-11-17): at 667×360 兵, 金 and 米 were
// cut off under the bar's edge, because the turn's words and 「命令书」, meant to be put away on a phone (src/phone.css), were
// bare text that a selector cannot hide. Short of room the figures break onto a second line, 金 米 under 城 将 兵.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign } from './game.mjs';

let game, page;
before(async () => {
  game = await startGame({ width: 667, height: 360 }); page = await game.open('&phone'); await newCampaign(page);
  // six-figure totals, about the most a realm reaches (a city holds at most 9999 gold)
  await page.evaluate(() => {
    const { g, G } = window.__game, mine = G.citiesOf(g, g.player);
    mine.forEach((c, i) => { c.gold = i ? 0 : 409959; c.rice = i ? 0 : 409959; });
    mine.flatMap((c) => c.officers).forEach((id, i) => { g.officers[id].soldiers = i ? 0 : 999999; });
    G.data().rules.books.fill(13); g.turnBooks = 13; g.books = 13;
  });
});
after(() => game?.close());

for (const [w, h] of [[568, 320], [667, 360], [730, 360]]) test(`at ${w}×${h} every figure and button of the top bar is in full view`, async () => {
  await page.setViewportSize({ width: w, height: h });
  await page.evaluate(() => window.__game.debug.hud());
  await page.waitForTimeout(150);
  const m = await page.evaluate(() => {
    const bar = document.querySelector('.topbar'), b = bar.getBoundingClientRect(), r = bar.querySelector('.res').getBoundingClientRect();
    const out = (el, box) => { const q = el.getBoundingClientRect(); return q.right > box.right + 0.5 || q.bottom > box.bottom + 0.5 || q.left < box.left - 0.5; };
    const book = bar.querySelector('.who:not(.turn) .books + b'), bookBox = book?.getBoundingClientRect();
    return { cut: [...bar.querySelectorAll('.res [data-k], .res .resg > span')].filter((s) => out(s, r) || out(s, b)).map((s) => s.textContent),
      buttons: [...bar.querySelectorAll('.tbtns .btn')].filter((s) => out(s, b)).map((s) => s.textContent),
      height: Math.round(b.height), turnShown: !!bar.querySelector('.who.turn')?.offsetWidth, sys: document.querySelector('.sysbtns').getBoundingClientRect().left - b.right,
      book: { text: book?.textContent, visible: !!book && getComputedStyle(book).display !== 'none' && bookBox.width > 0 && !out(book, b) } };
  });
  assert.deepEqual(m.cut, [], 'no figure under the edge');
  assert.deepEqual(m.buttons, []);
  assert.deepEqual(m.book, { text: '13/13', visible: true }, 'the exact books left / capacity stays visible beside the capped pips');
  assert.ok(m.height <= 40, `the bar stays low: ${m.height} px`);
  assert.equal(m.turnShown, false, "the turn's words are put away on a phone");
  assert.ok(m.sys >= 0, 'clear of ☰ 系统');
  assert.deepEqual(page.errors, []);
});

test('the phone reads the exact remaining books even when 13 and 9 share the same three pips', async () => {
  await page.setViewportSize({ width: 667, height: 360 });
  const read = async (left) => {
    await page.evaluate((left) => { window.__game.g.books = left; window.__game.debug.hud(); }, left);
    await page.waitForTimeout(100);
    return page.evaluate(() => {
      const count = document.querySelector('.topbar .who:not(.turn) .books + b');
      return { text: count?.textContent, shown: !!count && getComputedStyle(count).display !== 'none' && count.getBoundingClientRect().width > 0,
        used: [...document.querySelectorAll('.topbar .books i')].map((p) => p.classList.contains('used')) };
    });
  };
  try {
    assert.deepEqual(await read(13), { text: '13/13', shown: true, used: [false, false, false] });
    assert.deepEqual(await read(9), { text: '9/13', shown: true, used: [false, false, false] }, 'the number distinguishes states the three pips cannot');
    assert.deepEqual(await read(5), { text: '5/13', shown: true, used: [true, false, false] });
    assert.deepEqual(page.errors, []);
  } finally {
    await page.evaluate(() => { window.__game.g.books = 13; window.__game.debug.hud(); });
  }
});
