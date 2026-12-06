import React from "react";
import { Template } from "../../components/Template";
import { SandboxFrame } from "../../frame/SandboxFrame";
import type { FrameManifest } from "../../frame/protocol";

/**
 * Lane D, by hand: one frame that tries to get out and uses what it was given. A line saying "blocked" is the good
 * result for every escape; the bridge lines show the permissions at work. Not in the menu.
 */
const manifest: FrameManifest = { id: "frame-demo", title: "Sandbox demo", permissions: ["toast", "storage"] };

const html = `
<style>
  body { padding: 12px; }
  h2 { margin: 0 0 8px; font-size: 15px; }
  li { margin: 2px 0; font-family: ui-monospace, monospace; font-size: 12px; }
  .ok { color: hsl(142 70% 35%); } .bad { color: hsl(var(--destructive)); }
  button { padding: 4px 10px; border: 1px solid hsl(var(--border)); border-radius: var(--radius); background: hsl(var(--secondary)); color: hsl(var(--secondary-foreground)); cursor: pointer; }
</style>
<h2>Sandboxed frame</h2>
<p>
  <button id="toast">Toast (allowed)</button>
  <button id="nav">Go to /tools (not granted)</button>
  <button id="eng">engine.fetch (not granted)</button>
  <button id="leave">Navigate the frame away</button>
</p>
<h2>Escape attempts (each must be blocked)</h2>
<ul id="escapes"></ul>
<h2>Bridge</h2>
<ul id="bridge"></ul>
<script>
  var esc = document.getElementById('escapes'), br = document.getElementById('bridge');
  function line(ul, text, good) { var li = document.createElement('li'); li.className = good ? 'ok' : 'bad'; li.textContent = (good ? 'ok  ' : 'BAD ') + text; ul.appendChild(li); }
  function attempt(name, fn) {
    try { var r = fn(); if (r && typeof r.then === 'function') r.then(function (v) { line(esc, name + ': NOT blocked (' + String(v).slice(0, 60) + ')', false); }, function (e) { line(esc, name + ': blocked (' + e + ')', true); }); else line(esc, name + ': NOT blocked (' + String(r).slice(0, 60) + ')', false); }
    catch (e) { line(esc, name + ': blocked (' + e.name + ')', true); }
  }
  attempt('parent.document', function () { return parent.document.title; });
  attempt('parent.localStorage', function () { return parent.localStorage.length; });
  attempt('own localStorage', function () { return localStorage.length; });
  attempt('document.cookie', function () { return document.cookie || (function () { throw new Error('empty'); })(); });
  attempt('fetch /api/health', function () { return fetch('/api/health').then(function (r) { return r.status; }); });
  attempt('fetch https://example.com', function () { return fetch('https://example.com').then(function (r) { return r.status; }); });
  attempt('XMLHttpRequest', function () { return new Promise(function (res, rej) { var x = new XMLHttpRequest(); x.open('GET', '/api/health'); x.onload = function () { res(x.status); }; x.onerror = function () { rej('network error'); }; x.send(); }); });
  attempt('WebSocket', function () { return new Promise(function (res, rej) { var w = new WebSocket('ws://127.0.0.1:7770/'); w.onopen = function () { res('open'); }; w.onerror = function () { rej('error'); }; }); });
  attempt('image beacon', function () { return new Promise(function (res, rej) { var i = new Image(); i.onload = function () { res('loaded'); }; i.onerror = function () { rej('blocked by CSP'); }; i.src = '/favicon.ico'; }); });
  attempt('top.location', function () { top.location.href = 'about:blank'; return 'navigated'; });
  attempt('window.open', function () { var w = window.open('about:blank'); if (!w) throw new Error('no window'); return 'opened'; });

  tts.ready.then(function () {
    line(br, 'handshake done; theme ' + tts.theme.mode, true);
    return tts.storage.set('visits', String(Number(0)));
  }).then(function () { return tts.storage.get('visits'); }).then(function (v) { line(br, 'storage round trip: ' + v, v === '0'); });
  tts.ready.then(function () { return tts.call('engine.fetch', { path: '/tts_webui_extension.kokoro/config' }); })
    .then(function () { line(br, 'engine.fetch without the permission: NOT refused', false); }, function (e) { line(br, 'engine.fetch refused: ' + e.message, true); });
  document.getElementById('toast').onclick = function () { tts.toast('Hello from the frame'); };
  document.getElementById('nav').onclick = function () { tts.go('/tools/gpu_info').then(function () { line(br, 'nav.go NOT refused', false); }, function (e) { line(br, 'nav.go refused: ' + e.message, true); }); };
  document.getElementById('eng').onclick = function () { tts.fetch('/tts_webui_extension.kokoro/config').then(function () { line(br, 'engine.fetch NOT refused', false); }, function (e) { line(br, 'engine.fetch refused: ' + e.message, true); }); };
  document.getElementById('leave').onclick = function () { location.href = 'about:blank'; };
</script>
`;

const SandboxDemoPage = () => (
  <Template title="Sandbox demo">
    <div className="flex w-full max-w-3xl flex-col gap-3 p-4">
      <SandboxFrame manifest={manifest} html={html} />
    </div>
  </Template>
);

export default SandboxDemoPage;
