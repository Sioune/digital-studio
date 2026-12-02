'use strict';

// The preview entry (`/`) opens the AI workspace room so the candidate
// character is visible immediately. Tests written before that entry change
// expect the panorama: they click Fann or a station while the room board still
// covers the page, so every click waits until Playwright's 30 s timeout.
// Close the board exactly like the maintained UI tests do, then wait for the
// panorama to settle. A page that is already on the panorama is left alone.

module.exports = async function enterPanorama(page) {
  const isOpen = () => page.evaluate(() => !!document.querySelector('.studio-board.open'));
  if (!(await page.locator('.studio-board').count())) return;
  if (!(await isOpen())) return;
  const close = page.locator('#sb-close');
  if (await close.count()) {
    await close.click({ timeout: 5000 }).catch(() => {});
  }
  await page.waitForFunction(() => !document.querySelector('.studio-board.open'), null, { timeout: 8000 }).catch(() => {});
  await page.waitForFunction(() => document.querySelector('.app')?.dataset.sync === 'ready', null, { timeout: 8000 }).catch(() => {});
};
