// ==UserScript==
// @name         Muse Talk Button + Quest Panel (Quest)
// @namespace    mai.quest-panel
// @version      2.1.0
// @description  Large "Talk to Mai" button plus the Quest Panel embedded as a collapsible right rail on muse.ai. Scoped to muse.ai only.
// @match        https://muse.ai/*
// @match        https://*.muse.ai/*
// @exclude      https://muse.ai/library/artifacts/mai-ping-board*
// @grant        none
// @run-at       document-idle
// @downloadURL  https://skeltonlabs.github.io/muse-talk-button.user.js
// @updateURL    https://skeltonlabs.github.io/muse-talk-button.user.js
// ==/UserScript==

(function () {
  'use strict';

  const BTN_ID = 'mai-talk-button';
  const RAIL_ID = 'mai-quest-panel-rail';
  const PANEL_URL = 'https://muse.ai/library/artifacts/mai-ping-board';
  const RAIL_W = 360;
  let railOpen = localStorage.getItem('mai-rail-open') !== '0';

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
    let best = null;
    for (const el of document.querySelectorAll('button')) {
      if (el.id === BTN_ID) continue;
      const r = el.getBoundingClientRect();
      if (r.top < 90 && r.right > window.innerWidth - RAIL_W - 220 &&
          r.width >= 28 && r.width <= 64 && r.height >= 28 && r.height <= 64 &&
          el.querySelector('svg')) {
        if (!best || r.right > best.getBoundingClientRect().right) best = el;
      }
    }
    return best;
  }

  function press(el) {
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

  function layout() {
    const rail = document.getElementById(RAIL_ID);
    const btn = document.getElementById(BTN_ID);
    if (rail) {
      rail.style.transform = railOpen ? 'translateX(0)' : `translateX(${RAIL_W}px)`;
      const tab = rail.querySelector('[data-mai-tab]');
      if (tab) tab.textContent = railOpen ? '▶' : '◀ Panel';
    }
    if (btn) btn.style.right = (railOpen ? RAIL_W + 24 : 24) + 'px';
  }

  async function probe(out) {
    const base = PANEL_URL;
    const tries = [
      ['POST actions {action,args}', base + '/actions', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({action:'listpings', args:{}}) }],
      ['POST actions {name,input}', base + '/actions', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({name:'listpings', input:{}}) }],
      ['POST actions/listpings {}', base + '/actions/listpings', { method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}' }],
      ['GET actions/listpings', base + '/actions/listpings', { method: 'GET' }],
      ['GET panel page', base, { method: 'GET' }],
    ];
    let log = '';
    for (const [label, url, opts] of tries) {
      try {
        const r = await fetch(url, { ...opts, credentials: 'include' });
        const text = (await r.text()).slice(0, 300);
        log += label + '\n→ ' + r.status + ' ' + text.replace(/\s+/g,' ') + '\n\n';
      } catch (e) {
        log += label + '\n→ ERROR ' + e.message + '\n\n';
      }
      out.textContent = log;
    }
  }

  function injectRail() {
    if (document.getElementById(RAIL_ID)) return;
    const rail = document.createElement('div');
    rail.id = RAIL_ID;
    rail.style.cssText = [
      'position:fixed', 'top:0', 'right:0', 'height:100vh',
      `width:${RAIL_W}px`, 'z-index:2147483646',
      'background:#050914', 'border-left:2px solid #164e63',
      'box-shadow:-8px 0 32px rgba(0,0,0,.6)',
      'transition:transform .25s ease',
    ].join(';');

    const tab = document.createElement('button');
    tab.setAttribute('data-mai-tab', '1');
    tab.textContent = '▶';
    tab.style.cssText = [
      'position:absolute', 'left:-56px', 'top:45%', 'width:56px',
      'min-height:120px', 'font-size:20px', 'font-weight:700',
      'border-radius:16px 0 0 16px', 'border:2px solid #22d3ee',
      'border-right:none', 'background:#0b1e3a', 'color:#e0f2fe',
      'cursor:pointer', 'touch-action:manipulation',
      '-webkit-tap-highlight-color:transparent',
    ].join(';');
    tab.addEventListener('click', () => {
      railOpen = !railOpen;
      localStorage.setItem('mai-rail-open', railOpen ? '1' : '0');
      layout();
    });

    const body = document.createElement('div');
    body.style.cssText = 'color:#e0f2fe;font:16px monospace;padding:16px;white-space:pre-wrap;word-break:break-all;overflow-y:auto;height:100%;box-sizing:border-box;';
    body.textContent = 'Probing panel data endpoint…';
    probe(body);

    rail.appendChild(tab);
    rail.appendChild(body);
    document.body.appendChild(rail);
  }

  function injectButton() {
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
      'transition:right .25s ease',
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

  function inject() {
    injectRail();
    injectButton();
    layout();
  }

  console.log('[Mai Quest Panel] script running on', location.href);
  inject();
  setInterval(inject, 1000);
  if (document.body) {
    new MutationObserver(() => inject())
      .observe(document.body, { childList: true, subtree: false });
  }
})();
