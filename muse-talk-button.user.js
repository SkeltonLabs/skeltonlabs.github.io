// ==UserScript==
// @name         Muse Talk Button + Quest Panel (Quest)
// @namespace    mai.quest-panel
// @version      4.0.0
// @description  Large "Talk to Mai" button plus Quest Panel overlay rail on muse.ai. Panel data relays from the panel tab via BroadcastChannel. Scoped to muse.ai only.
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
  const RAIL_ID = 'mai-quest-panel-rail';
  const PANEL_PATH = '/library/artifacts/mai-ping-board';
  const RAIL_W = 360;
  const channel = ('BroadcastChannel' in window) ? new BroadcastChannel('mai-quest-panel') : null;

  // ---------- Panel tab: relay mode ----------
  // The Space runs in a sealed frame; the host page DOM around it still
  // shows the panel (host-rendered), so scrape visible text sections.
  // Host library page: listen to the frame bridge, relay summaries.
  if (location.pathname.startsWith(PANEL_PATH)) {
    if (!channel) return;
    setInterval(() => channel.postMessage({ type: 'heartbeat', at: Date.now(), from: 'host' }), 3000);
    const seenTypes = {};
    window.addEventListener('message', (e) => {
      try {
        const d = e.data;
        const full = typeof d === 'string' ? d : JSON.stringify(d);
        const m = full.match(/"type":"([^"]+)"/g) || [];
        for (const x of m) seenTypes[x] = (seenTypes[x] || 0) + 1;
        const interesting = /ping|notif|action|board|quest/i.test(full);
        channel.postMessage({
          type: 'bridge-message', at: Date.now(), origin: e.origin,
          summary: (interesting ? 'INTERESTING\n' + full.slice(0, 2500)
            : 'types seen: ' + Object.entries(seenTypes).map(([k, v]) => k + ' x' + v).join('\n')),
        });
      } catch (err) { /* ignore */ }
    });
    return;
  }
  // Any frame showing the panel (cvm-frame or its blob child): relay state.
  const looksLikePanel = () => document.body && /Quest active/.test(document.body.innerText || '');
  if (location.pathname.startsWith('/api/hatch/cvm-frame') || location.protocol === 'blob:' || looksLikePanel()) {
    if (!channel) return;
    let lastSent = '';
    function snapshot() {
      const text = document.body ? document.body.innerText : '';
      const sliderOn = /Quest active[\s\S]{0,80}\bON\b/.test(text);
      // Pings section: between PINGS header and NOTIFICATIONS (if present)
      let pings = '';
      const pIdx = text.search(/\bPINGS\b/);
      if (pIdx >= 0) {
        const rest = text.slice(pIdx + 5);
        const nIdx = rest.search(/\bNOTIFICATIONS\b/i);
        pings = (nIdx >= 0 ? rest.slice(0, nIdx) : rest).trim().slice(0, 1200);
      }
      let notifs = '';
      const nIdx2 = text.search(/\bNOTIFICATIONS\b/i);
      if (nIdx2 >= 0) notifs = text.slice(nIdx2 + 13).trim().slice(0, 2000);
      return { type: 'panel-state', at: Date.now(), sliderOn, pings, notifs, debug: location.href.slice(0,60) + ' len=' + text.length + ' head=' + text.slice(0,120).replace(/\n/g,' / ') };
    }
    setInterval(() => {
      if (!looksLikePanel()) { channel.postMessage({ type: 'heartbeat', at: Date.now() }); return; }
      const s = snapshot();
      const key = s.sliderOn + '|' + s.pings + '|' + s.notifs;
      if (key !== lastSent) { lastSent = key; channel.postMessage(s); }
      else channel.postMessage({ type: 'heartbeat', at: Date.now() });
    }, 3000);
    channel.onmessage = (e) => {
      if (e.data && e.data.type === 'request-state') {
        lastSent = '';
        channel.postMessage(snapshot());
      }
    };
    // Intercept the panel's own data calls (its text is sealed in a blob frame).
    const origFetch = window.fetch;
    window.fetch = async function (...args) {
      const res = await origFetch.apply(this, args);
      try {
        const url = typeof args[0] === 'string' ? args[0] : (args[0] && args[0].url) || '';
        const body = args[1] && args[1].body ? String(args[1].body).slice(0, 200) : '';
        if (/action/i.test(url) || /listpings|getnotifications|getboardstate/i.test(body)) {
          const clone = res.clone();
          clone.text().then((txt) => {
            channel.postMessage({ type: 'action-capture', at: Date.now(), url: url.slice(0, 160), req: body, res: txt.slice(0, 3000) });
          }).catch(() => {});
        }
      } catch (e) { /* ignore */ }
      return res;
    };
    console.log('[Mai Quest Panel] relay mode on panel tab');
    return;
  }

  // ---------- Chat pages: Talk button + overlay rail ----------
  let railOpen = localStorage.getItem('mai-rail-open') !== '0';
  let audioCtx = null;
  let lastPingKey = null;
  let lastHeard = 0;

  function ensureAudio() {
    if (!audioCtx) {
      try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }

  function chime() {
    ensureAudio();
    if (!audioCtx) return;
    const t = audioCtx.currentTime;
    [880, 1318].forEach((freq, i) => {
      const o = audioCtx.createOscillator();
      const g = audioCtx.createGain();
      o.frequency.value = freq;
      o.type = 'sine';
      g.gain.setValueAtTime(0.0001, t + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.5);
      o.connect(g).connect(audioCtx.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.55);
    });
  }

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
      'color:#e0f2fe', 'font-family:system-ui,sans-serif',
      'overflow-y:auto', 'box-sizing:border-box', 'padding:20px',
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
      ensureAudio();
      layout();
    });
    rail.appendChild(tab);

    const clock = document.createElement('div');
    clock.setAttribute('data-mai-clock', '1');
    clock.style.cssText = 'font-size:56px;font-weight:800;text-align:center;line-height:1.1;';
    rail.appendChild(clock);

    const date = document.createElement('div');
    date.setAttribute('data-mai-date', '1');
    date.style.cssText = 'font-size:17px;letter-spacing:2px;text-align:center;color:#67e8f9;text-transform:uppercase;margin-bottom:18px;';
    rail.appendChild(date);

    const status = document.createElement('button');
    status.setAttribute('data-mai-status', '1');
    status.style.cssText = 'width:100%;font-size:21px;font-weight:800;text-align:center;padding:18px 14px;border-radius:16px;background:#0b1e3a;border:2px solid #22d3ee;color:#e0f2fe;margin-bottom:18px;cursor:pointer;touch-action:manipulation;min-height:72px;';
    const renderSlider = () => {
      const on = localStorage.getItem('mai-quest-active') === '1';
      status.textContent = on ? 'Quest active — chimes ON' : 'Quest chimes OFF — tap to turn on';
      status.style.background = on ? '#0369a1' : '#0b1e3a';
    };
    status.addEventListener('click', () => {
      const on = localStorage.getItem('mai-quest-active') === '1';
      localStorage.setItem('mai-quest-active', on ? '0' : '1');
      ensureAudio(); renderSlider();
      if (!on) chime();
    });
    renderSlider();
    rail.appendChild(status);

    const soundBtn = document.createElement('button');
    soundBtn.textContent = '🔔 Tap to enable chime in this window';
    soundBtn.style.cssText = 'width:100%;min-height:64px;font-size:19px;font-weight:700;border-radius:16px;border:none;background:#facc15;color:#111827;cursor:pointer;margin-bottom:18px;touch-action:manipulation;';
    soundBtn.addEventListener('click', () => { ensureAudio(); chime(); });
    rail.appendChild(soundBtn);

    const pingsHead = document.createElement('div');
    pingsHead.textContent = 'PINGS';
    pingsHead.style.cssText = 'font-size:15px;letter-spacing:3px;color:#67e8f9;margin-bottom:8px;';
    rail.appendChild(pingsHead);

    const pings = document.createElement('div');
    pings.setAttribute('data-mai-pings', '1');
    pings.style.cssText = 'font-size:19px;white-space:pre-wrap;word-break:break-word;background:#0b1e3a;border:1px solid #164e63;border-radius:16px;padding:14px;margin-bottom:18px;min-height:80px;';
    pings.textContent = '—';
    rail.appendChild(pings);

    const notifHead = document.createElement('div');
    notifHead.textContent = 'PHONE NOTIFICATIONS';
    notifHead.style.cssText = 'font-size:15px;letter-spacing:3px;color:#67e8f9;margin-bottom:8px;';
    rail.appendChild(notifHead);

    const notifs = document.createElement('div');
    notifs.setAttribute('data-mai-notifs', '1');
    notifs.style.cssText = 'font-size:17px;white-space:pre-wrap;word-break:break-word;background:#0b1e3a;border:1px solid #164e63;border-radius:16px;padding:14px;min-height:80px;';
    notifs.textContent = '—';
    rail.appendChild(notifs);

    document.body.appendChild(rail);
  }

  function tickClock() {
    const rail = document.getElementById(RAIL_ID);
    if (!rail) return;
    const now = new Date();
    const clock = rail.querySelector('[data-mai-clock]');
    const date = rail.querySelector('[data-mai-date]');
    if (clock) clock.textContent = now.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    if (date) date.textContent = now.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });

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
      ensureAudio();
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

  if (channel) {
    channel.onmessage = (e) => {
      const d = e.data || {};
      lastHeard = Date.now();
      if (d.type === 'bridge-message') {
        const rail3 = document.getElementById(RAIL_ID);
        if (!rail3) return;
        const pings3 = rail3.querySelector('[data-mai-pings]');
        const status3 = rail3.querySelector('[data-mai-status]');
        if (status3) status3.textContent = 'Bridge message from panel frame';
        if (pings3) pings3.textContent = (d.origin || '') + '\n' + (d.summary || '');
        return;
      }
      if (d.type === 'action-capture') {
        const rail2 = document.getElementById(RAIL_ID);
        if (!rail2) return;
        const pings2 = rail2.querySelector('[data-mai-pings]');
        const status2 = rail2.querySelector('[data-mai-status]');
        if (status2) status2.textContent = 'Captured panel data call';
        if (pings2) pings2.textContent = d.url + '\nREQ ' + d.req + '\nRES ' + d.res;
        return;
      }
      if (d.type !== 'panel-state') return;
      const rail = document.getElementById(RAIL_ID);
      if (!rail) return;
      const status = rail.querySelector('[data-mai-status]');
      const pings = rail.querySelector('[data-mai-pings]');
      const notifs = rail.querySelector('[data-mai-notifs]');
      if (status) status.textContent = d.sliderOn ? 'Quest active — chimes on' : 'Quest slider OFF on panel [' + (d.debug || '') + ']';
      if (pings) pings.textContent = d.pings || '—';
      if (notifs) notifs.textContent = d.notifs || '—';
      if (lastPingKey !== null && d.pings !== lastPingKey && d.sliderOn) chime();
      lastPingKey = d.pings;
    };
    setTimeout(() => channel.postMessage({ type: 'request-state' }), 1500);
  }

  // Watch chat for new Mai messages: tail-text change, one chime per burst.
  let lastTail = '';
  let lastChimeAt = 0;
  setInterval(() => {
    if (localStorage.getItem('mai-quest-active') !== '1') return;
    const main = document.querySelector('main') || document.body;
    const text = (main.innerText || '').replace(/\s+/g, ' ');
    const tail = text.slice(-400);
    if (lastTail && tail !== lastTail && Date.now() - lastChimeAt > 12000) {
      lastChimeAt = Date.now();
      chime();
      const rail = document.getElementById(RAIL_ID);
      const pings = rail && rail.querySelector('[data-mai-pings]');
      if (pings) pings.textContent = 'New message in chat · ' + new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    }
    lastTail = tail;
  }, 2000);

  console.log('[Mai Quest Panel] overlay running on', location.href);
  inject();
  setInterval(inject, 1000);
  setInterval(tickClock, 1000);
  tickClock();
  if (document.body) {
    new MutationObserver(() => inject())
      .observe(document.body, { childList: true, subtree: false });
  }
})();
