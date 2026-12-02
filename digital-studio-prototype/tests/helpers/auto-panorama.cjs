'use strict';

// Legacy room/panorama tests boot the page with their own inline helpers, so
// they cannot be patched at a single call site. This module patches the shared
// Playwright entry once: every page created after it runs `goto` closes the
// preview's workspace board and settles on the panorama, matching what the
// maintained UI tests do explicitly. It is a no-op when the panorama is already
// shown, and it never touches the page's own navigation state.

const enterPanorama = require('./enter-panorama.cjs');
const { chromium } = require('playwright');

const KEY = Symbol.for('digital-studio.test.auto-panorama');

if (!chromium[KEY]) {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...args) => {
    const browser = await launch(...args);
    const openPage = browser.newPage.bind(browser);
    browser.newPage = async (...pageArgs) => {
      const page = await openPage(...pageArgs);
      const goto = page.goto.bind(page);
      page.goto = async (...gotoArgs) => {
        const response = await goto(...gotoArgs);
        await enterPanorama(page);
        return response;
      };
      return page;
    };
    return browser;
  };
  chromium[KEY] = true;
}

module.exports = chromium;
