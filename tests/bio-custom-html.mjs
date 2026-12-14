/* global document, window, localStorage */
// Typing into pasted HTML in the Bio Studio, with a real mouse and keyboard.
// Requires the local studio server. node tests/bio-custom-html.mjs [origin] [file.html]
//
// Pastes a bio built the way creators hand-write them (one styled wrapper,
// a gradient heading, a letter collage, a table, a collapsible, ruby, a
// video), then types into it on the canvas and checks that each edit lands in
// that element only, with every style around it kept, and that Undo works.
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.argv[2] || 'http://localhost:5173';
const SAMPLE = process.argv[3] ? await fs.readFile(process.argv[3], 'utf8') : `<div style="background: radial-gradient(ellipse at top, #1b2533 0%, #000 100%); color: #e8e8e8; padding: 18px; border-radius: 10px;">

<p style="text-align: center; font-style: italic; border: 1px solid #7f1d1d; padding: 12px 14px;">✦ A hook line with <strong style="color: #dc2626;">bold</strong> in it. ✦</p>

<h1 style="text-align: center; font-family: Georgia, serif; font-size: 44px; background: linear-gradient(180deg, #ffffff 0%, #60a5fa 100%); -webkit-background-clip: text; background-clip: text; color: transparent;">Heroine Name</h1>

<div style="background: repeating-linear-gradient(0deg, #e7e2d8 0 22px, #ddd6c9 22px 23px); padding: 16px 8px 12px; text-align: center;">
<span style="display:inline-block;white-space:nowrap;"><span style="display:inline-block;background:#f5f5f4;color:#0a0a0a;transform:rotate(-6deg);">C</span><span style="display:inline-block;background:#dc2626;color:#fff;transform:rotate(3deg);">O</span></span>
</div>

<div style="max-width: 300px; margin: 18px auto 6px; background: #0b0b0d;">
  <video controls="" playsinline="" preload="metadata" src="https://example.com/clip.mp4" style="width: 100%; display: block;"></video>
  <p style="margin: 8px 6px 0; font-size: 13px; background: #1e293b; border-radius: 14px;">watch this. be afraid.</p>
</div>

<table style="width: 100%; border-collapse: collapse;">
  <tbody><tr style="background: linear-gradient(90deg, #7f1d1d, #1a0505);"><th style="padding: 8px; color: #fff;">her plan</th><th style="padding: 8px; color: #fff;">reality</th></tr>
  <tr><td style="padding: 7px; color: #fca5a5;">steals your fries</td><td style="padding: 7px;">one fry at a time</td></tr>
</tbody></table>

<p style="text-align: center; line-height: 2.6;"><ruby>Tais-toi<rt style="font-size: 10px; color: #f9a8d4;">shut up</rt></ruby></p>

<details style="background: #0d0d0d; border: 1px solid #7f1d1d; padding: 12px;">
<summary style="cursor: pointer; color: #dc2626; font-weight: bold;">✦ The Plan <span style="font-size: 11px; color: #6b7280;">(tap)</span></summary>
<p style="margin-top: 10px;">The secret plan, inside.</p>
</details>

<p style="background: #0b0b0b;">✧ find me — [[discord]]</p>

</div>`;

let failed = 0;
const check = (ok, what) => { console.log((ok ? 'PASS ' : 'FAIL ') + what); if (!ok) failed++; };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
page.on('pageerror', (e) => { console.log('PAGE ERROR ' + e.message); failed++; });
try {
  await page.goto(origin + '/bio/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.JBM && document.querySelector('#frame'));
  await page.waitForTimeout(800);

  // Import → Paste existing HTML → Open as a new bio.
  await page.click('#btn-import');
  await page.getByText('Paste existing HTML…').click();
  await page.locator('.modal textarea, textarea.code').last().fill(SAMPLE);
  await page.getByRole('button', { name: 'Open as a new bio' }).click();
  await page.waitForTimeout(800);

  const frame = page.frameLocator('#frame');
  const code = () => page.locator('#code').inputValue();
  const before = await code();

  const places = await frame.locator('#jbm-slot [data-raw]').count();
  check(places >= 10, 'the pasted HTML offers places to type (' + places + ')');
  check(await frame.locator('#jbm-slot [data-raw]', { hasText: '[[discord]]' }).count() === 0 &&
        await frame.locator('#jbm-slot [data-raw]', { hasText: 'find me' }).count() === 0,
        'text holding a [[variable]] is not offered (an edit would bake its value in)');
  check(!before.includes('data-ed') && !before.includes('data-raw'), 'the exported HTML carries no editing marks');

  async function typeInto(locator, text, { enter = true } = {}) {
    await locator.dblclick();
    await page.waitForTimeout(150);
    await page.keyboard.press('Control+A');
    await page.keyboard.type(text);
    if (enter) await page.keyboard.press('Enter');
    await page.waitForTimeout(400);
  }

  // The gradient heading.
  await typeInto(frame.locator('#jbm-slot h1'), 'Celeste Guillot');
  let now = await code();
  check(/<h1 style="[^"]*background-clip: text[^"]*">Celeste Guillot<\/h1>/.test(now), 'typing into the heading replaces its text and keeps its gradient style');
  check(!now.includes('Heroine Name'), 'the old heading text is gone');

  // One letter of the collage.
  await typeInto(frame.locator('#jbm-slot span', { hasText: /^O$/ }), 'X');
  now = await code();
  check(/transform:rotate\(3deg\);">X<\/span>/.test(now), 'one collage letter changes, its tilt kept');

  // A table cell.
  await typeInto(frame.locator('#jbm-slot td', { hasText: 'steals your fries' }), 'steals your heart');
  now = await code();
  check(now.includes('<td style="padding: 7px; color: #fca5a5;">steals your heart</td>'), 'a table cell is typed into, its colour kept');

  // Shift+Enter is a line break inside the element, Enter finishes.
  const bubble = frame.locator('#jbm-slot p', { hasText: 'watch this' });
  await bubble.dblclick();
  await page.keyboard.press('End');
  await page.keyboard.press('Shift+Enter');
  await page.keyboard.type('second line');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  now = await code();
  check(/watch this\. be afraid\.<br>second line<\/p>/.test(now), 'Shift+Enter writes a <br>; Enter finishes (' + (now.match(/watch this[^<]*(<br>[^<]*)?<\/p>/) || [''])[0] + ')');
  check(now.includes('<video controls="" playsinline="" preload="metadata" src="https://example.com/clip.mp4"'), 'the video beside it is untouched');

  // The collapsible's title: typing a space does not fold it.
  const det = frame.locator('#jbm-slot details');
  const openBefore = await det.evaluate((d) => d.open);
  await typeInto(frame.locator('#jbm-slot summary'), 'The Real Plan ', { enter: false });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  now = await code();
  check(now.includes('<summary style="cursor: pointer; color: #dc2626; font-weight: bold;">The Real Plan </summary>') ||
        now.includes('<summary style="cursor: pointer; color: #dc2626; font-weight: bold;">The Real Plan&nbsp;</summary>'),
        'a collapsible\'s title is typed into, spaces and all');
  check((await det.evaluate((d) => d.open)) === openBefore, 'and it did not open or close while typing');

  // Every style attribute of the paste is still there, apart from the one
  // that was typed over on purpose: the "(tap)" span inside the summary,
  // selected with the rest of its text.
  const styles = (s) => (s.match(/style="/g) || []).length;
  check(styles(now) === styles(before) - 1, 'no other style attribute lost (' + styles(before) + ' → ' + styles(now) + ', one typed over)');
  check(now.includes('✦ A hook line with <strong style="color: #dc2626;">bold</strong> in it. ✦'), 'text nobody typed into is exactly as pasted');

  // Undo goes back one edit at a time.
  await page.locator('#frame').click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+Z');
  await page.waitForTimeout(400);
  now = await code();
  check(now.includes('✦ The Plan') && now.includes('Celeste Guillot'), 'Undo takes back the last edit only');
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
