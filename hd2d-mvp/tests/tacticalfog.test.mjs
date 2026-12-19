// 白兵 under a pale veil in a squarish window (D218, 万鹏程@devblog: 三星折叠屏，布阵清楚，开战后整个画面像蒙了一层白雾). The field's fog
// stood at a fixed 26–70 from the lens, while the camera backs off to fit the board above the console: at 829×690 (about a
// foldable's inner screen) it went from 28 to 36 as the fight's HUD came up and the far row took 31% fog, at 720×640 41%. The fog
// now backs off with the camera (src/tacticalview.js update()), so the board stays as clear as in the 1280×800 framing.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startGame, skipIntro } from './game.mjs';

let game;
before(async () => { game = await startGame({ width: 1280, height: 800 }); });
after(() => game?.close());

// Once the camera has come to rest: its distance, and the share of fog at the board's near and far rows (three.js fogs by view depth).
async function settled(page) {
  await page.waitForTimeout(600);
  for (let last = null, still = 0, i = 0; i < 100; i++) {
    const m = await page.evaluate(() => {
      const { camera: c, scene: { fog: f } } = window.__game.tview, V = c.position.constructor;
      c.updateMatrixWorld();
      const at = (z) => { const d = -new V(0, 0.3, z).applyMatrix4(c.matrixWorldInverse).z; return Math.max(0, Math.min(1, (d - f.near) / (f.far - f.near))); };
      return { dist: +c.position.distanceTo(new V(0, 0, 1.1)).toFixed(1), near: at(4.5), far: at(-4.5), range: [f.near, f.far] };
    });
    still = m.dist === last ? still + 1 : 0; last = m.dist;
    if (still >= 5) return m;
    await page.waitForTimeout(200);
  }
  throw new Error('the camera never came to rest');
}

for (const [query, sizes] of [['', [[1280, 800], [884, 768], [829, 690], [720, 640], [690, 829]]], ['&phone', [[829, 690], [812, 375]]]]) {
  test(`白兵${query && ' on a phone'}: the fog never veils the board, however far the camera backs off`, async () => {
    const page = await game.open(query);
    try {
      await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
      await skipIntro(page);
      await page.evaluate(() => { window.__game.debug.quickTactical(51, 38, 5, { human: 'a' }); });
      await page.waitForSelector('.tq-formation, .tq-start', { timeout: 60000 });
      if (await page.locator('.tq-formation').count()) { await page.locator('.tq-form').first().click(); await page.locator('.tq-deploy:not(.arming)').click(); }
      await page.waitForSelector('.tq-start button:not(.arming)', { timeout: 30000 });
      let farthest = 0;
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        const m = await settled(page), at = `${w}×${h}: ${JSON.stringify(m)}`;
        farthest = Math.max(farthest, m.dist);
        assert.ok(m.near <= 0.01 && m.far <= 0.07, `the board is clear, ${at}`);
        if (m.dist <= 25) assert.deepEqual(m.range, [26, 70], `the tuned framing keeps its haze, ${at}`);
      }
      assert.ok(farthest > 32, `one of the windows makes the camera back off (${farthest})`);
      assert.deepEqual(page.errors, []);
    } finally { await page.context().close(); }
  });
}
