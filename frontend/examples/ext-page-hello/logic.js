// Runs in the sandbox: no network, no DOM. `args` is what the button sent.
tts.define({
  state: { count: 0 },
  fns: {
    greet(args, ctx) {
      const count = ctx.state.count + 1;
      ctx.setState({ count });
      return { state: { greeting: "Hello, " + String(args.name || "stranger") + "! (from sandboxed logic, call " + count + ")" } };
    },
  },
});
