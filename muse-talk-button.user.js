// ==UserScript==
// @name         Muse Talk Button (Quest)
// @namespace    mai.quest-panel
// @version      1.0.1
// @description  Injects a large "Talk to Mai" button on muse.ai that clicks the site's own voice-call (phone) icon. Scoped to muse.ai only.
// @match        https://muse.ai/*
// @match        https://*.muse.ai/*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://skeltonlabs.github.io/muse-talk-button.user.js
// @updateURL    https://skeltonlabs.github.io/muse-talk-button.user.js
// ==/UserScript==

(function () {
  'use strict';

  const BTN_ID = 'mai-talk-button';

  // Find the site's voice-call button. Muse's UI changes over time, so we
  // try several signals in order and take the first match:
  //  1. aria-label / title mentioning call, voice, or talk
  //  2. a button in the top-right header area containing an SVG
  //     (the phone icon sits top-right, next to invite/gift)
  function findCallButton() {
    const candidates = document.querySelectorAll('button, [role="button"], a');
    for (const el of candidates) {
      if (el.id === BTN_ID) continue;
      const label = (
        (el.getAttribute('aria-label') || '') + ' ' +
        (el.getAttribute('title') || '') + ' ' +
        (el.textContent || '')
      ).toLowerCase();
      if (/\b(call|voice|talk to|start call|phone)\b/.test(label) &&
          !/video/.test(label)) {
        return el;
      }
    }
    // Fallback: top-right-most small icon button in the header.
    let best = null;
    for (const el of document.querySelectorAll('button')) {
      if (el.id === BTN_ID) continue;
      const r = el.getBoundingClientRect();
      if (r.top < 90 && r.right > window.innerWidth - 220 &&
          r.width >= 28 && r.width <= 64 && r.height >= 28 && r.height <= 64 &&
          el.querySelector('svg')) {
        if (!best || r.right > best.getBoundingClientRect().right) best = el;
      }
    }
    return best;
  }

  function press(el) {
    // Full pointer sequence: some React handlers listen for pointerdown,
    // not just click. Synthetic events are untrusted (isTrusted=false);
    // if muse.ai ignores them, this is where it will fail.
    const r = el.getBoundingClientRect();
    const opts = {
      bubbles: true, cancelable: true, composed: true,
      clientX: r.left + r.width / 2, clientY: r.top + r.height / 2,
      pointerId: 1, pointerType: 'touch', isPrimary: true,
    };
    el.dispatchEvent(new PointerEvent('pointerdown', opts));
    el.dispatchEvent(new MouseEvent('mousedown', opts));
    el.dispatchEvent(new PointerEvent('pointerup', opts));
    el.dispatchEvent(new MouseEvent('mouseup', opts));
    el.click();
  }

  function inject() {
    if (document.getElementById(BTN_ID)) return;
    const btn = document.createElement('button');
    btn.id = BTN_ID;
    btn.textContent = '🎙 Talk to Mai';
    btn.style.cssText = [
      'position:fixed', 'right:24px', 'bottom:110px', 'z-index:2147483647',
      'min-width:280px', 'min-height:110px', 'padding:20px 32px',
      'font-size:32px', 'font-weight:700', 'border-radius:24px',
      'border:2px solid #22d3ee', 'background:#0b1e3a', 'color:#e0f2fe',
      'box-shadow:0 0 24px rgba(34,211,238,.45)', 'cursor:pointer',
      'touch-action:manipulation', '-webkit-tap-highlight-color:transparent',
    ].join(';');
    btn.addEventListener('click', () => {
      const target = findCallButton();
      if (target) {
        press(target);
        btn.textContent = '🎙 Calling…';
        setTimeout(() => { btn.textContent = '🎙 Talk to Mai'; }, 4000);
      } else {
        btn.textContent = '⚠ Call button not found';
        setTimeout(() => { btn.textContent = '🎙 Talk to Mai'; }, 4000);
      }
    });
    document.body.appendChild(btn);
  }

  console.log('[Mai Talk Button] script running on', location.href);
  inject();
  // Muse is a SPA; keep re-injecting if a re-render wipes the button.
  setInterval(inject, 1000);
  if (document.body) {
    new MutationObserver(() => inject())
      .observe(document.body, { childList: true, subtree: false });
  }
})();
