// The strategy HUD's panels make way for each other at the sizes the desktop window allows (feedback D47,
// 2026-11-12): the dock and the command list a group opens above it (placeFly, 2026-11-14) never cover the city panel,
// 结束本月行动, the log or the top bar, whichever group is open, and every officer row's numbers can be scrolled into
// full view. src/app.js placeStrategyHud and placeFly, src/ui.css.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, newCampaign, openCmds } from './game.mjs';

let game, page;
before(async () => {
  game = await startGame({ width: 1600, height: 900 }); page = await game.open(); await newCampaign(page, '刘备');
  await page.waitForSelector('.dock');
  // A crowded home city, as in the player's photo: seven officers, a search note and wide top-bar numbers (in memory).
  await page.evaluate(() => {
    const { g, G, strategy } = window.__game, home = g.factions[g.player].city, t = g.cities[home], rulers = new Set(g.factions.map((f) => f.ruler));
    for (const c of g.cities) for (let i = c.officers.length - 1; c !== t && i >= 0 && t.officers.length < 7; i--) if (!rulers.has(c.officers[i])) t.officers.push(...c.officers.splice(i, 1));
    t.gold = 12094; t.rice = 20644; (g.searched ||= {})[home] = { at: g.year * 12 + g.month, what: '发现了米 81' };
    strategy.refresh(g);
    [...document.querySelectorAll('.ctag')].find((e) => e.textContent.includes(G.cityName(home))).click();
  });
  await page.waitForFunction(() => document.querySelectorAll('.citypanel .off').length === 7);
});
after(() => game?.close());

const look = () => page.evaluate(async () => {
  const R = (s) => { const e = document.querySelector(s); return e && e.getClientRects().length ? e.getBoundingClientRect() : null; };
  const ov = (a, b) => (a && b ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) : 0);
  const b = { top: R('.topbar'), city: R('.citypanel'), dock: R('.dock'), fly: R('.dock .acts'), end: R('.endturn'), log: R('.rightcol .logbox'), sys: R('.sysbtns') };
  const keys = Object.keys(b), overlaps = [];
  for (let i = 0; i < keys.length; i++) for (let j = i + 1; j < keys.length; j++) if (ov(b[keys[i]], b[keys[j]]) > 0) overlaps.push(`${keys[i]}/${keys[j]}`);
  const hidden = [];
  for (const row of document.querySelectorAll('.citypanel .off')) {
    row.scrollIntoView({ block: 'nearest' }); await new Promise((f) => requestAnimationFrame(f));
    for (const el of [row.querySelector('.tr'), row.querySelector('.sub')]) {
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(r.right - 2, r.bottom - 6);
      if (!hit || !el.contains(hit)) hidden.push(row.querySelector('.nm').textContent);
    }
  }
  // The list's notch stands on its group's button: how far its middle is from the button's.
  const on = R('.dock .tabs .btn.on'), cx = b.fly && on ? b.fly.left + parseFloat(getComputedStyle(document.querySelector('.dock .acts')).getPropertyValue('--fly-caret')) : null;
  const caret = cx == null || Number.isNaN(cx) ? null : Math.round(Math.abs(cx - (on.left + on.width / 2)));
  return { overlaps, hidden: [...new Set(hidden)], caret, offscreen: keys.filter((k) => b[k] && (b[k].left < 0 || b[k].top < 0 || b[k].right > innerWidth || b[k].bottom > innerHeight)) };
});

for (const [width, height] of [[1024, 600], [1100, 650], [1101, 650], [1280, 720]]) {
  test(`${width}×${height}: no HUD panel covers another, whichever group is open`, async () => {
    await page.setViewportSize({ width, height });
    await page.waitForTimeout(100); // the resize event places the panels
    for (const tab of ['城', '军', '仓', '町', '谋']) {
      await openCmds(page, tab);
      await page.mouse.move(3, 3);
      const r = await look();
      assert.deepEqual({ overlaps: r.overlaps, hidden: r.hidden, offscreen: r.offscreen }, { overlaps: [], hidden: [], offscreen: [] }, `${width}×${height} ${tab}`);
      assert.ok(r.caret != null && r.caret <= 2, `${width}×${height} ${tab}: the notch points at its group (${r.caret})`);
    }
  });
}

test('at 1600×900 the dock stays in the middle of the screen', async () => {
  await page.setViewportSize({ width: 1600, height: 900 });
  const mid = () => page.evaluate(() => { const d = document.querySelector('.dock').getBoundingClientRect(); return Math.round(d.left + d.width / 2); });
  await page.waitForFunction(() => innerWidth === 1600);
  await page.waitForTimeout(100); // the resize event places it
  assert.ok(Math.abs((await mid()) - 800) <= 1, String(await mid()));
});

test('resize while the list is open: it is placed again', async () => {
  await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(100);
  await openCmds(page, '町');
  await page.setViewportSize({ width: 1024, height: 600 }); await page.waitForTimeout(150);
  const r = await look();
  assert.deepEqual([r.overlaps, r.offscreen], [[], []]); assert.ok(r.caret != null && r.caret <= 2, String(r.caret));
});

test('the dock is as wide closed as with any group open', async () => {
  await page.setViewportSize({ width: 1600, height: 900 }); await page.waitForTimeout(100);
  const w = () => page.evaluate(() => Math.round(document.querySelector('.dock').getBoundingClientRect().width));
  await openCmds(page, '城'); await page.locator('.dock .tabs .btn.on').click(); // closed
  const closed = await w();
  for (const tab of ['城', '军', '町']) { await openCmds(page, tab); assert.equal(await w(), closed, tab); }
});

// The still of a command's 命令演出 stands beside the list, on the side with room, and over no panel.
test('the still stands beside the list, clear of the panels', async () => {
  await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(100);
  await openCmds(page, '城');
  await page.locator('.dock .acts .cmd', { hasText: '开发' }).hover();
  await page.waitForSelector('.cmd-preview.on canvas');
  const r = await page.evaluate(() => {
    const R = (s) => document.querySelector(s)?.getBoundingClientRect(), ov = (a, b) => (a && b ? Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)) : 0);
    const pv = R('.cmd-preview'), fly = R('.dock .acts');
    return { over: ['.dock .acts', '.dock .tabs', '.citypanel', '.rightcol .logbox', '.topbar', '.endturn'].filter((s) => ov(pv, R(s)) > 0), beside: pv.right <= fly.left || pv.left >= fly.right, in: pv.left >= 0 && pv.right <= innerWidth && pv.top >= 0 };
  });
  assert.deepEqual(r, { over: [], beside: true, in: true });
  await page.mouse.move(3, 3);
});

test('many command books keep the strategy top bar to one row inside the screen', async () => {
  const saved = await page.evaluate(() => {
    const { g, G } = window.__game;
    return { books: G.data().rules.books.slice(), owned: g.books, turnBooks: g.turnBooks };
  });
  try {
    await page.setViewportSize({ width: 1463, height: 823 });
    await page.waitForFunction(() => innerWidth === 1463);
    await page.evaluate(() => {
      const { g, debug, G } = window.__game;
      G.data().rules.books.fill(13);
      g.turnBooks = 13; g.books = 13;
      debug.hud();
    });
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const rect = (e) => { const b = e.getBoundingClientRect(); return { left: b.left, right: b.right, top: b.top, bottom: b.bottom }; };
      const bar = document.querySelector('.topbar'), sys = document.querySelector('.sysmenu-btn');
      const date = bar.querySelector('.date'), views = bar.querySelector('.tbtns');
      return {
        bar: rect(bar), sys: rect(sys), dateTop: rect(date).top, viewsTop: rect(views).top,
        pips: bar.querySelectorAll('.books i').length,
        count: bar.querySelector('.books + b')?.textContent,
        pipUsed: [...bar.querySelectorAll('.books i')].map((p) => p.classList.contains('used')),
      };
    });
    assert.equal(r.pips, 3, 'the pips stay a compact proportion, while the exact number remains beside them');
    assert.equal(r.count, '13/13', 'the numeric counter shows exact remaining / capacity while the pips summarize the proportion');
    assert.deepEqual(r.pipUsed, [false, false, false], 'a full stock of books leaves every pip unused');
    const states = await page.evaluate(() => {
      const { g, debug } = window.__game;
      const read = () => ({ count: document.querySelector('.topbar .books + b')?.textContent, used: [...document.querySelectorAll('.topbar .books i')].map((p) => p.classList.contains('used')) });
      g.books = 5; debug.hud(); const half = read();
      g.books = 1; debug.hud(); const one = read();
      g.books = 13; debug.hud();
      return { half, one };
    });
    assert.deepEqual(states.half, { count: '5/13', used: [true, false, false] }, 'the pips follow the spent proportion while the exact count stays visible');
    assert.deepEqual(states.one, { count: '1/13', used: [true, true, false] }, 'one remaining book shows its exact count and still leaves one unused pip');
    assert.ok(Math.abs(r.viewsTop - r.dateTop) < 10, `the view buttons stay on the bar's first row: ${JSON.stringify(r)}`);
    assert.ok(r.bar.left >= 0 && r.bar.right <= 1463, `the bar stays inside the window: ${JSON.stringify(r)}`);
    assert.ok(r.bar.right <= r.sys.left - 9 || r.bar.bottom <= r.sys.top, `the bar stays clear of ☰ 系统: ${JSON.stringify(r)}`);
    await page.evaluate(() => {
      document.body.dataset.input = 'pad';
      document.querySelector('.topbar .res').style.minWidth = '700px';
      dispatchEvent(new Event('resize'));
    });
    await page.waitForTimeout(100);
    const pad = await page.evaluate(() => {
      const bar = document.querySelector('.topbar').getBoundingClientRect();
      const date = document.querySelector('.topbar .date').getBoundingClientRect();
      const views = document.querySelector('.topbar .tbtns').getBoundingClientRect();
      return { barH: bar.height, viewsTop: views.top, dateTop: date.top, zoom: getComputedStyle(document.querySelector('.topbar')).zoom };
    });
    assert.equal(await page.locator('.topbar .record-hints').count(), 0, 'the removed record-shortcut legend leaves no hidden row in the top bar');
    assert.ok(pad.barH < 50, `a gamepad does not make the top bar taller: ${JSON.stringify(pad)}`);
    assert.ok(Math.abs(pad.viewsTop - pad.dateTop) < 10, `a gamepad keeps the view buttons on the first row: ${JSON.stringify(pad)}`);
    assert.ok(+pad.zoom < 1, `a wide gamepad bar shrinks only when needed: ${JSON.stringify(pad)}`);
    const frames = await page.evaluate(async () => {
      const bar = document.querySelector('.topbar'), out = [];
      for (let i = 0; i < 12; i++) {
        dispatchEvent(new Event('resize'));
        await new Promise((r) => requestAnimationFrame(r));
        const b = bar.getBoundingClientRect();
        out.push([b.left, b.width, b.height, +getComputedStyle(bar).zoom]);
      }
      return out;
    });
    for (let i = 1; i < frames.length; i++) assert.deepEqual(frames[i], frames[0], 'the fitted gamepad bar stays put instead of breathing');
    const extreme = await page.evaluate(async () => {
      const bar = document.querySelector('.topbar');
      document.querySelector('.topbar .res').style.minWidth = '1600px';
      dispatchEvent(new Event('resize'));
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const b = bar.getBoundingClientRect(), sys = document.querySelector('.sysmenu-btn').getBoundingClientRect();
      return { right: b.right, sysLeft: sys.left, left: b.left, zoom: +getComputedStyle(bar).zoom };
    });
    assert.ok(extreme.left >= 0 && extreme.right <= 1463, `an extreme bar stays on screen: ${JSON.stringify(extreme)}`);
    assert.ok(extreme.right <= extreme.sysLeft - 9, `at the zoom floor it wraps inside the room instead of covering ☰ 系统: ${JSON.stringify(extreme)}`);
    const cleared = await page.evaluate(async () => {
      const bar = document.querySelector('.topbar'), sys = document.querySelector('.sysmenu-btn');
      sys.style.display = 'none'; dispatchEvent(new Event('resize'));
      await new Promise((r) => requestAnimationFrame(r));
      const state = { wrap: bar.classList.contains('wrap'), zoom: bar.style.zoom, room: bar.style.getPropertyValue('--bar-room') };
      sys.style.removeProperty('display'); dispatchEvent(new Event('resize'));
      return state;
    });
    assert.deepEqual(cleared, { wrap: false, zoom: '', room: '' }, 'losing the system button clears the fitted state');
  } finally {
    await page.evaluate((saved) => {
      const { g, G } = window.__game;
      G.data().rules.books.splice(0, saved.books.length, ...saved.books);
      g.books = saved.owned; g.turnBooks = saved.turnBooks;
      document.body.dataset.input = 'mouse';
      document.querySelector('.topbar .res').style.removeProperty('min-width');
      window.__game.debug.hud();
    }, saved);
    await page.setViewportSize({ width: 1600, height: 900 });
  }
});

test('the command-book denominator stays at the turn-start allowance when cities change mid-turn', async () => {
  const saved = await page.evaluate(() => {
    const { g } = window.__game;
    return { owners: g.cities.map((c) => c.faction), books: g.books, turnBooks: g.turnBooks };
  });
  try {
    await page.setViewportSize({ width: 1600, height: 900 });
    const r = await page.evaluate(() => {
      const { g, G, debug } = window.__game;
      const gained = g.cities.filter((c) => c.faction !== g.player).slice(0, 5);
      for (const c of gained) c.faction = g.player;
      g.turnBooks = 7; g.books = 6;
      const before = G.books(g, g.player);
      gained[0].faction = G.NONE;
      const after = G.books(g, g.player);
      debug.hud();
      const read = () => ({ count: document.querySelector('.topbar .books + b')?.textContent, used: [...document.querySelectorAll('.topbar .books i')].map((p) => p.classList.contains('used')) });
      const full = read();
      g.books = 4; debug.hud();
      return { before, after, full, lower: read() };
    });
    assert.ok(r.after < r.before, 'losing a city lowers the current city allowance');
    assert.equal(r.full.count, '6/7', 'losing a city does not change the displayed denominator');
    assert.deepEqual(r.full.used, [false, false, false], 'the remaining count uses the fixed turn allowance for pip proportions');
    assert.equal(r.lower.count, '4/7', 'spending books changes only the numerator');
    assert.deepEqual(r.lower.used, [true, false, false], 'pips still use the turn-start allowance after the city count changed');
  } finally {
    await page.evaluate((saved) => {
      const { g, debug } = window.__game;
      g.cities.forEach((c, i) => { c.faction = saved.owners[i]; });
      g.books = saved.books; g.turnBooks = saved.turnBooks;
      debug.hud();
    }, saved);
  }
});

test('a command vignette blinks the pip it is about to burn, and blinks only the number when no pip changes', async () => {
  const saved = await page.evaluate(() => {
    const { g, G } = window.__game, c = g.cities[g.factions[g.player].city];
    return { books: G.data().rules.books.slice(), owned: g.books, turnBooks: g.turnBooks, gold: c.gold, industry: c.industry };
  });
  try {
    await page.setViewportSize({ width: 1600, height: 900 });
    await page.evaluate(async () => { (await import('./src/pace.js')).setPace(4); });
    const runDevelop = async (total, left) => {
      await page.evaluate(({ total, left }) => {
        const { g, debug, G } = window.__game, c = g.cities[g.factions[g.player].city];
        G.data().rules.books.fill(total); g.turnBooks = total; g.books = left; c.gold = 3000; c.industry = 0; debug.hud();
      }, { total, left });
      await openCmds(page, '城');
      await page.locator('.dock .acts .cmd', { hasText: '开发' }).click();
      await page.locator('.modal [data-k="industry"]').click();
      await page.locator('.modal tr[data-id]').first().click();
      await page.locator('.modal .runok').click();
      await page.waitForSelector('.vig-book');
      const blinking = await page.evaluate(() => ({
        pips: [...document.querySelectorAll('.topbar .books i')].map((p) => p.classList.contains('blink')),
        number: document.querySelector('.topbar .books + b')?.classList.contains('blink'),
      }));
      await page.waitForSelector('.vig-book.spent');
      const spent = await page.evaluate(() => ({
        pips: [...document.querySelectorAll('.topbar .books i')].map((p) => ({ used: p.classList.contains('used'), burn: p.classList.contains('burn'), blink: p.classList.contains('blink') })),
        count: document.querySelector('.topbar .books + b')?.textContent,
      }));
      await page.waitForFunction(() => !document.querySelector('.vig, .vig-book, .shade, .banner'), null, { timeout: 15000 });
      return { blinking, spent };
    };

    const none = await runDevelop(13, 13);
    assert.deepEqual(none.blinking, { pips: [false, false, false], number: true }, 'at 13/13 one book spent crosses no pip: only the number blinks');
    assert.deepEqual(none.spent, { pips: [{ used: false, burn: false, blink: false }, { used: false, burn: false, blink: false }, { used: false, burn: false, blink: false }], count: '12/13' }, 'no pip is burned when the proportional state does not change');

    const one = await runDevelop(3, 3);
    assert.deepEqual(one.blinking, { pips: [true, false, false], number: true }, 'at 3/3 the same first pip that becomes used blinks');
    assert.deepEqual(one.spent, { pips: [{ used: true, burn: true, blink: false }, { used: false, burn: false, blink: false }, { used: false, burn: false, blink: false }], count: '2/3' }, 'the blinked pip is the one that burns, and the count is remaining / capacity');
  } finally {
    await page.evaluate(async ({ saved }) => {
      const { g, debug, G } = window.__game, c = g.cities[g.factions[g.player].city];
      G.data().rules.books.splice(0, saved.books.length, ...saved.books); g.books = saved.owned;
      g.turnBooks = saved.turnBooks;
      c.gold = saved.gold; c.industry = saved.industry;
      (await import('./src/pace.js')).setPace(1);
      debug.hud();
    }, { saved });
  }
});
