// The logic of the page logic-demo: plain JavaScript that runs in the sandbox (src/sandbox). No network, no DOM. It
// reaches the outside only through ctx.cap. `args` is what the page's button sent; ctx.host is the same object.
tts.define({
  // $logic.<name> in the page
  state: { calls: 0, last: "" },
  fns: {
    suggest(args, ctx) {
      const calls = ctx.state.calls + 1;
      ctx.setState({ calls, last: args.mode + " @ " + args.temperature });
      const t = Math.round(Math.min(2, args.temperature * (args.mode === "wild" ? 1.5 : args.mode === "lively" ? 1.2 : 0.8)) * 100) / 100;
      // an envelope: the page applies `state` to its declared fields
      return { state: { note: "Try temperature " + t + " for " + args.mode + " (suggestion " + calls + ")" } };
    },
    async readPrivileges(args, ctx) {
      const priv = await ctx.cap("ext.call", { fn: "privileges" });
      return { state: { keys: Object.keys(priv || {}).sort() } };
    },
    spin() {
      for (;;) {}
    },
  },
});
