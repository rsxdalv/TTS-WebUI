/*
 * The guest side of lane B (see ./protocol.ts). This text runs first in the
 * sandbox Worker, then the extension's own logic code in the same scope. It is
 * not a security boundary: the extension's code can break it, and then only
 * its own logic suffers, because the host checks every message it gets. The
 * boundary is the iframe (opaque origin, CSP without network).
 *
 * An extension's logic looks like:
 *
 *   tts.define({
 *     state: { presets: [] },
 *     async init(ctx) { ctx.setState({ presets: await ctx.cap("audiocpp.models", {}) }); },   // optional: runs once, when the host is connected
 *     fns: {
 *       async load(args, ctx) {
 *         const list = await ctx.cap("audiocpp.models", {});   // a host capability
 *         ctx.setState({ presets: list });
 *       },
 *       apply({ name }, ctx) {                                   // ctx.host is the page state
 *         return { temperature: ctx.host.temperature * 0.5 };    // the return value goes to the page
 *       },
 *     },
 *   });
 */
"use strict";
(function () {
  var PROTOCOL_VERSION = 1;
  var def = null;
  var port = null;
  var hostState = null;
  var logicState = {};
  var capSeq = 0;
  var caps = Object.create(null);

  // JSON-normalize what leaves the sandbox: drops undefined and functions, and throws on a cycle or a BigInt,
  // which is better said here than as a refused message.
  function json(v) {
    return v === undefined ? null : JSON.parse(JSON.stringify(v));
  }
  function send(m) {
    if (port) port.postMessage(m);
  }
  function text(args) {
    return Array.prototype.map
      .call(args, function (a) {
        if (typeof a === "string") return a;
        try {
          return JSON.stringify(a);
        } catch (e) {
          return String(a);
        }
      })
      .join(" ")
      .slice(0, 3900);
  }
  function log(level, args) {
    send({ t: "log", level: level, text: text(args) });
  }
  ["log", "info", "debug"].forEach(function (k) {
    console[k] = function () {
      log("log", arguments);
    };
  });
  console.warn = function () {
    log("warn", arguments);
  };
  console.error = function () {
    log("error", arguments);
  };
  // An error nobody caught (a timer callback, say) is output, not the end of the sandbox.
  self.addEventListener("error", function (e) {
    e.preventDefault();
    log("error", [e.message || "error"]);
  });
  self.addEventListener("unhandledrejection", function (e) {
    e.preventDefault();
    log("error", ["unhandled rejection: " + (e.reason && e.reason.message ? e.reason.message : e.reason)]);
  });

  function message(e) {
    return String(e && e.message ? e.message : e).slice(0, 1900);
  }

  var ctx = {
    get state() {
      return json(logicState);
    },
    get host() {
      return json(hostState);
    },
    /** Merge `patch` (an object) into the logic's state; the page sees it as $logic. */
    setState: function (patch) {
      patch = json(patch);
      if (patch === null || typeof patch !== "object" || Array.isArray(patch)) throw new TypeError("setState takes an object");
      Object.assign(logicState, patch);
      send({ t: "state", patch: patch });
    },
    /** Ask the host for a capability. It must be one the extension's permissions name; the answer is a promise. */
    cap: function (name, args) {
      return new Promise(function (resolve, reject) {
        var id = ++capSeq;
        caps[id] = { resolve: resolve, reject: reject };
        try {
          send({ t: "cap", id: id, name: String(name), args: json(args === undefined ? null : args) });
        } catch (e) {
          delete caps[id];
          reject(e);
        }
      });
    },
    log: function () {
      log("log", arguments);
    },
  };

  self.tts = Object.freeze({
    /** Declare the logic once: `{ state?: object, fns: { name(args, ctx) } }`. */
    define: function (d) {
      if (def) throw new Error("tts.define was called twice");
      if (!d || typeof d !== "object" || !d.fns || typeof d.fns !== "object") throw new TypeError("tts.define needs { fns }");
      var fns = Object.create(null);
      Object.keys(d.fns).forEach(function (k) {
        if (typeof d.fns[k] !== "function") throw new TypeError("fns." + k + " is not a function");
        fns[k] = d.fns[k];
      });
      if (d.init !== undefined && typeof d.init !== "function") throw new TypeError("init is not a function");
      def = { fns: fns, init: d.init };
      logicState = json(d.state === undefined ? {} : d.state);
      if (logicState === null || typeof logicState !== "object" || Array.isArray(logicState)) throw new TypeError("state is not an object");
    },
  });

  function run(m) {
    var f = def && def.fns[m.fn];
    if (!f) {
      send({ t: "result", id: m.id, ok: false, error: "no function " + String(m.fn).slice(0, 80) });
      return;
    }
    Promise.resolve()
      .then(function () {
        return f(m.args, ctx);
      })
      .then(
        function (value) {
          send({ t: "result", id: m.id, ok: true, value: json(value) });
        },
        function (e) {
          send({ t: "result", id: m.id, ok: false, error: message(e) });
        }
      );
  }

  function onHost(e) {
    var m = e.data;
    if (!m || typeof m !== "object") return;
    if (m.t === "call") run(m);
    else if (m.t === "host-state") hostState = m.state;
    else if (m.t === "cap-result") {
      var c = caps[m.id];
      if (!c) return;
      delete caps[m.id];
      if (m.ok) c.resolve(m.value);
      else c.reject(new Error(String(m.error)));
    }
  }

  // The relay passes the port in the first message the Worker gets. The extension's code has run by then.
  self.onmessage = function (e) {
    if (!e.data || !e.data.port) return;
    port = e.data.port;
    self.onmessage = null;
    port.onmessage = onHost;
    if (!def) {
      self.postMessage({ t: "fatal", error: "the code never called tts.define" });
      return;
    }
    try {
      send({ t: "ready", v: PROTOCOL_VERSION, fns: Object.keys(def.fns), state: json(logicState) });
    } catch (err) {
      log("error", ["could not start: " + message(err)]);
      return;
    }
    // The first thing the logic does on its own, e.g. read what the backend offers. A failure is output, not the end.
    if (def.init) {
      Promise.resolve()
        .then(function () {
          return def.init(ctx);
        })
        .catch(function (e) {
          log("error", ["init failed: " + message(e)]);
        });
    }
  };
})();
