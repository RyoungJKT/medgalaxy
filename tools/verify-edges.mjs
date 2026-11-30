// tools/verify-edges.mjs
// The link mesh rests while no link is lit (src/components/EdgeNetwork.jsx):
// it is hidden, and its ribbon vertices are not rebuilt, so the position
// attribute's version does not move. Anything that lights links wakes it.
//
//   node tools/with-server.mjs --port 5286 -- tools/verify-edges.mjs
//
// Checks, at 1440 by 900 at pixel ratio 2, with the film finished at once (it starts no tour):
//   - home rest: the mesh is hidden and the position version holds over 2 s;
//   - selecting a disease, hovering one, and connections mode (no hub, then a
//     hub focused) each show links: visible, lit vertices, version moving;
//   - after each, the mesh is hidden again within 1 s and holds rest for 2 s.
// Prints one PASS or FAIL line per check and exits 1 on any failure.
import puppeteer from 'puppeteer-core';
import { FILM } from '../src/utils/filmTimeline.js';
import { withFilm } from './lib/opening-film.mjs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
// The film: behind ?opening=film since the opening story became the default.
const URL = withFilm(process.env.MG_URL || 'http://localhost:5280');
const REST_WITHIN_MS = 1000;
const HOLD_MS = 2000;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
let checks = 0;
const check = (ok, msg) => {
  checks++;
  if (!ok) fails++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`);
};

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: 'new',
  args: ['--window-size=1440,900', '--use-gl=angle'],
});
try {
  const [page] = await browser.pages();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 2 });
  await page.goto(URL, { waitUntil: 'networkidle2', timeout: 60000 });
  await page.waitForFunction('window._store !== undefined', { timeout: 20000 });

  // Click the title, then finish the film straight to home rest.
  await page.evaluate(() => {
    const el = document.querySelector('[style*="z-index: 200"], [style*="zIndex: 200"]');
    if (el) el.click(); else window._store.getState().setIntroStarted();
  });
  await page.waitForFunction('window._store.getState().overtureActive || window._store.getState().overtureDone', { timeout: 20000, polling: 50 });
  // Skip the way a visitor does: once the skip grace has passed (SKIP_GRACE_MS,
  // 600 ms after the click, in src/store.js), so the compressed film flies the
  // camera home. A bare finishOverture() now leaves the camera on the fly-in's
  // end seat. If the skip is not taken, the film plays out (FILM.END).
  await wait(800);
  await page.evaluate(() => window._store.getState().skipOverture());
  await page.waitForFunction('window._store.getState().overtureDone', { timeout: (FILM.END + 15) * 1000 });
  // The film no longer starts a tour, so there is none to wait for; the stop
  // below only guards against one left running.
  await page.evaluate(() => { const s = window._store.getState(); if (s.tmPhase !== 'idle') s.stopTimeMachine(); });
  await page.waitForFunction(
    'window._store.getState().tmPhase === "idle" && (!window.__scene.tm || (!window.__scene.tm.active && !window.__scene.tm.exit))',
    { timeout: 20000, polling: 100 },
  );
  // The camera has stopped flying home.
  await page.waitForFunction(`(() => {
    const p = window.__scene.camera.position;
    const prev = window.__edgesCamPrev || null;
    window.__edgesCamPrev = [p.x, p.y, p.z];
    return !!prev && Math.abs(Math.hypot(p.x, p.y, p.z) - Math.hypot(prev[0], prev[1], prev[2])) < 0.05;
  })()`, { timeout: 30000, polling: 250 });
  await wait(2000);

  const probe = () => page.evaluate(() => {
    const m = window.__scene.edgeMesh;
    if (!m) return null;
    const vis = m.geometry.attributes.aVis.array;
    let lit = 0;
    for (let i = 0; i < vis.length; i++) if (vis[i] > 0) lit++;
    return {
      version: m.geometry.attributes.position.version,
      visible: m.visible,
      lit,
      film: m.material.uniforms.uFilmAlpha.value,
    };
  });

  if (!(await probe())) throw new Error('window.__scene.edgeMesh is not published');

  // At rest: hidden, and the version holds over 2 s.
  const holds = async (label) => {
    const a = await probe();
    await wait(HOLD_MS);
    const b = await probe();
    check(!a.visible && !b.visible && a.version === b.version,
      `${label}: at rest for ${HOLD_MS / 1000} s (visible ${a.visible} -> ${b.visible}, `
      + `position version ${a.version} -> ${b.version}, lit verts ${b.lit}, film ${b.film})`);
  };
  // Back at rest within 1 s of leaving a mode, then held.
  const restsAgain = async (label) => {
    const t0 = Date.now();
    let s = await probe();
    while (s.visible && Date.now() - t0 < REST_WITHIN_MS + 500) {
      await wait(50);
      s = await probe();
    }
    const ms = Date.now() - t0;
    check(!s.visible && ms <= REST_WITHIN_MS,
      `${label}: hidden again within ${REST_WITHIN_MS} ms (${s.visible ? 'still visible' : `${ms} ms`}, lit verts ${s.lit})`);
    await holds(`${label}, held`);
  };
  // Live: visible, links lit, and the version moving.
  const live = async (label) => {
    await wait(600);
    const a = await probe();
    await wait(500);
    const b = await probe();
    check(b.visible && b.lit > 0 && b.version > a.version,
      `${label}: links shown (visible ${b.visible}, lit verts ${b.lit}, position version ${a.version} -> ${b.version})`);
  };

  await holds('home');

  const sel = await page.evaluate(() => {
    const s = window._store.getState();
    s.selectDisease(0);
    return s.diseases[0].id;
  });
  await live(`select ${sel}`);
  await page.evaluate(() => window._store.getState().deselect());
  await restsAgain('deselect');

  const hov = await page.evaluate(() => {
    const s = window._store.getState();
    s.setHovered(5);
    return s.diseases[5].id;
  });
  await live(`hover ${hov}`);
  await page.evaluate(() => window._store.getState().setHovered(null));
  await restsAgain('hover off');

  await page.evaluate(() => { const s = window._store.getState(); s.setConnFocusIdx(-1); s.setActiveMode('connections'); });
  await live('connections mode, no hub');
  const hubId = await page.evaluate(() => {
    const { connCounts, diseases } = window._store.getState();
    const top = [...connCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    return diseases[top].id;
  });
  await page.evaluate((id) => window._store.getState().connFocusSelect(id), hubId);
  await live(`connections mode, hub ${hubId} focused`);
  await page.evaluate(() => { const s = window._store.getState(); s.setConnFocusIdx(-1); s.setActiveMode(null); s.deselect(); });
  await restsAgain('connections closed');

  check(!errors.length, `no page errors${errors.length ? ` (${errors.slice(0, 3).join(' | ')})` : ''}`);
} catch (e) {
  checks++;
  fails++;
  console.log(`FAIL  the check could not run: ${e.message}`);
} finally {
  await browser.close();
}
if (fails) {
  console.log(`FAIL  ${fails} of ${checks} checks`);
  process.exit(1);
}
console.log(`PASS  all ${checks} checks`);
