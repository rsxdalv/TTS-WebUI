/*
 * The relay: the one script that runs on the iframe's own thread. It holds no
 * extension code. It makes the Worker (which is where the extension's code
 * runs, so it cannot navigate the frame, open windows or touch the DOM),
 * hands it the MessagePort, and reports a fatal error. After that the host and
 * the Worker talk over the port and the relay only sits there.
 *
 * It is a classic script inside srcdoc, so it cannot import anything.
 */
(function () {
  var host = window.parent;
  var booted = false;
  var storage = "open";
  try {
    void window.localStorage;
  } catch (e) {
    storage = "blocked";
  }
  // The host refuses to go on unless the origin is opaque ("null"): a frame that shares the app's origin is not a sandbox.
  host.postMessage({ t: "hello", origin: window.origin, storage: storage }, "*");

  window.addEventListener("message", function (e) {
    if (booted || e.source !== host) return;
    var d = e.data;
    if (!d || d.t !== "boot" || typeof d.prelude !== "string" || typeof d.code !== "string" || !e.ports || !e.ports[0]) return;
    booted = true;
    try {
      var url = URL.createObjectURL(new Blob([d.prelude, "\n;\n", d.code], { type: "text/javascript" }));
      var worker = new Worker(url);
      // A syntax error in the code stops the whole script, prelude included, so it surfaces here.
      worker.onerror = function (ev) {
        ev.preventDefault();
        host.postMessage({ t: "fatal", error: String(ev.message || "the logic code failed to load").slice(0, 500) }, "*");
      };
      // The prelude says "fatal" this way when the code ran but defined no logic. Nothing else is forwarded.
      worker.onmessage = function (ev) {
        if (ev.data && ev.data.t === "fatal") host.postMessage({ t: "fatal", error: String(ev.data.error || "").slice(0, 500) }, "*");
      };
      worker.postMessage({ port: e.ports[0] }, [e.ports[0]]);
    } catch (err) {
      host.postMessage({ t: "fatal", error: String((err && err.message) || err).slice(0, 500) }, "*");
    }
  });
})();
