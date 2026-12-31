// ==UserScript==
// @name         Tampermonkey Test Banner
// @namespace    mai.quest-panel
// @version      1.0.0
// @description  Diagnostic: puts a bright banner at the top of every page to prove userscripts execute in this browser.
// @match        *://*/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://skeltonlabs.github.io/tampermonkey-test.user.js
// @updateURL    https://skeltonlabs.github.io/tampermonkey-test.user.js
// ==/UserScript==

(function () {
  'use strict';
  function inject() {
    if (document.getElementById('mai-tm-test')) return;
    const d = document.createElement('div');
    d.id = 'mai-tm-test';
    d.textContent = '✅ Tampermonkey is running scripts on this page';
    d.style.cssText = [
      'position:fixed', 'top:0', 'left:0', 'right:0', 'z-index:2147483647',
      'background:#16a34a', 'color:#fff', 'font-size:24px', 'font-weight:700',
      'text-align:center', 'padding:14px', 'font-family:system-ui,sans-serif',
    ].join(';');
    document.body.appendChild(d);
  }
  inject();
  setInterval(inject, 1000);
})();
