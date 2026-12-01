import React from "react";
import { Button } from "../../ui/button";
import { Input } from "../../ui/input";
import { Label } from "../../ui/label";
import { RadioGroup, RadioGroupItem } from "../../ui/radio-group";
import { errorText, goSendJson } from "../../../functions/goData";
import { controlUrl, usePrivileges } from "../../../functions/privileges";
import {
  accessOf,
  DEFAULT_CONTROL_PORT,
  DEFAULT_SERVER_PORT,
  securityBody,
  securityFormOf,
  securityProblems,
  type Access,
  type SecurityForm,
  type Settings,
} from "../../settings/serverSettingsModel";
import type { NoticeActions } from "../registry";

const AMBER =
  "rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-100";

/** One option: what it is, what keeping the safe choice costs, and what turning it off risks. */
const Option = ({
  id,
  title,
  keeps,
  risk,
  riskLabel = "If you turn it off:",
  children,
}: {
  id: string;
  /** A heading; left out where the checkbox label says the same. */
  title?: string;
  /** What you put up with while the safe choice stays. */
  keeps: string;
  /** What turning it off opens. */
  risk: string;
  riskLabel?: string;
  children: React.ReactNode;
}) => (
  <div className="flex flex-col gap-2 rounded-md border p-3" data-option={id}>
    <div className="flex flex-col gap-0.5">
      {title && <span className="text-sm font-medium">{title}</span>}
      {children}
    </div>
    <p className="text-xs text-muted-foreground">
      <span className="font-medium text-foreground">Kept as it is:</span> {keeps}
    </p>
    <p className="text-xs text-muted-foreground">
      <span className="font-medium text-foreground">{riskLabel}</span> {risk}
    </p>
  </div>
);

const Check = ({
  id,
  checked,
  disabled,
  onChange,
  label,
}: {
  id: string;
  checked: boolean;
  disabled: boolean;
  onChange: (v: boolean) => void;
  label: string;
}) => (
  <div className="flex items-start gap-2">
    <input
      id={id}
      type="checkbox"
      className="mt-1"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
    />
    <Label htmlFor={id} className="font-normal">
      {label}
    </Label>
  </div>
);

/**
 * The first-start splash (notice `setup.security`): the app starts with the
 * safe choices, this says what they are and what they cost, and lets the
 * person change them. Nothing changes unless they press Save; Save only
 * appears after a change. Saving a setting that decides who can reach the app
 * is refused on the normal port, so there it is read-only and points to the
 * control port.
 */
export const SetupSplash = ({ actions }: { actions: NoticeActions }) => {
  const privileges = usePrivileges();
  const [saved, setSaved] = React.useState<Settings | null>(null);
  const [form, setForm] = React.useState<SecurityForm | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState("");
  const [applied, setApplied] = React.useState(false);

  React.useEffect(() => {
    const ac = new AbortController();
    fetch("/api/go-data/server-settings", { signal: ac.signal })
      .then((r) => (r.ok ? (r.json() as Promise<Settings>) : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((s) => {
        setSaved(s);
        setForm(securityFormOf(s));
      })
      .catch((e) => !ac.signal.aborted && setError(errorText(e)));
    return () => ac.abort();
  }, []);

  // Until we know which port this is, nothing can be changed.
  const readOnly = !privileges || privileges.mode === "blocked" || !privileges.allowed;
  const onControlElsewhere = privileges?.mode === "blocked" ? controlUrl(privileges) : "";

  const set = (patch: Partial<SecurityForm>) => setForm((f) => (f ? { ...f, ...patch } : f));
  const pickAccess = (a: Access) => {
    if (!form || !saved) return;
    if (a === "network") set({ access: a, name: "0.0.0.0" });
    else if (a === "local") set({ access: a, name: accessOf(saved.server_name) === "local" ? saved.server_name : "127.0.0.1" });
    else set({ access: a, name: accessOf(form.name) === "custom" ? form.name : "" });
  };

  const body = saved && form ? securityBody(form, saved) : {};
  const changed = Object.keys(body).length > 0;
  const problems = form ? securityProblems(form, saved) : [];

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await goSendJson<Settings>("PUT", "/api/go-data/server-settings", body);
      setApplied(true);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  if (applied) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm">
          Saved. The new choices are written to <code>config.json</code> and take effect when the launcher is
          restarted. Until then the app keeps running with the settings it started with.
        </p>
        <div className="flex justify-end">
          <Button onClick={actions.done}>Close</Button>
        </div>
      </div>
    );
  }

  const exposed = form ? form.access !== "local" : false;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-2 text-sm">
        <p>
          This app can generate audio, run extensions and, from its launcher, install software on this computer.
          So it starts <strong>closed</strong>: only this computer can open it, and the pages that install or
          change things sit on a second address, the <em>control port</em>.
        </p>
        <p className="text-muted-foreground">
          These are the choices, shown as they are now. Nothing changes unless you change it and press Save; if you
          do nothing, the app keeps using them. Each one says what keeping it costs you and what turning it off
          opens. You can come back to all of them later in Settings &gt; Server settings.
        </p>
      </div>

      {onControlElsewhere && (
        <p className={AMBER}>
          This is the normal port, which does not change these settings. They are shown here, and changed on the{" "}
          <a className="underline" href={onControlElsewhere}>
            control port
          </a>
          .
        </p>
      )}

      {form && saved && (
        <div className="flex flex-col gap-3">
          <Option
            id="control-port"
            title="Control port"
            keeps={`the launcher, the Installed page and these settings are at port ${DEFAULT_CONTROL_PORT}, not on the address you normally use. Change the number only if another program uses it.`}
            risk="a port that clashes with another program stops the launcher from starting."
            riskLabel="If you change it:"
          >
            <span className="text-xs text-muted-foreground">
              A second port for what changes this computer: the Launcher and Installed pages, starting and stopping
              extensions, these settings. It serves the same pages. Because it is another address, a script in an
              extension page on the normal port cannot reach it. <code>proxy.control_port</code>
            </span>
            <Input
              id="setup-control-port"
              aria-label="Control port"
              className="mt-1 w-32"
              inputMode="numeric"
              placeholder={String(DEFAULT_CONTROL_PORT)}
              disabled={readOnly}
              value={form.controlPort}
              onChange={(e) => set({ controlPort: e.target.value.replace(/[^0-9]/g, "") })}
            />
          </Option>

          <Option
            id="control-local"
            keeps="you cannot install, update or launch from a phone or another computer; do that on this one."
            risk="every device that can reach the port can install software here."
          >
            <Check
              id="setup-control-local"
              label="The control port listens on this computer only"
              checked={form.controlLocal}
              disabled={readOnly}
              onChange={(v) => set({ controlLocal: v })}
            />
          </Option>

          <Option
            id="block-main"
            keeps="to install or remove an extension, start or stop one, or change these settings, open the control port address instead of the normal one."
            risk="that all works on the normal port too (still from this computer only), where scripts of extension pages run, next to the installer."
          >
            <Check
              id="setup-block-main"
              label="The normal port does not allow installing extensions"
              checked={form.blockMain}
              disabled={readOnly}
              onChange={(v) => set({ blockMain: v })}
            />
          </Option>

          <Option
            id="block-add-ons"
            keeps="add-ons (extra pages and buttons that extensions bring) only appear on the normal port, not in the launcher."
            risk="add-on modules are code that runs with the page's own rights; on the control port that is next to the installer."
          >
            <Check
              id="setup-block-add-ons"
              label="The control port does not load add-ons"
              checked={form.blockAddOns}
              disabled={readOnly}
              onChange={(v) => set({ blockAddOns: v })}
            />
          </Option>

          <Option
            id="network"
            title="Network"
            keeps="phones and other computers cannot open the app at all."
            risk="the app's own pages have no password: anyone who can reach this computer on the network can generate audio and use the app. There is no login."
            riskLabel="If you open it up:"
          >
            <span className="text-xs text-muted-foreground">Which address the app listens on, and who can reach it.</span>
            <RadioGroup
              value={form.access}
              onValueChange={(v) => pickAccess(v as Access)}
              disabled={readOnly}
              className="mt-1 gap-2"
            >
              <div className="flex items-start gap-2">
                <RadioGroupItem value="local" id="setup-access-local" className="mt-1" />
                <Label htmlFor="setup-access-local" className="flex flex-col gap-0.5 font-normal">
                  <span className="font-medium">Only this computer</span>
                  <span className="text-xs text-muted-foreground">Nobody else on the network can open it.</span>
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="network" id="setup-access-network" className="mt-1" />
                <Label htmlFor="setup-access-network" className="flex flex-col gap-0.5 font-normal">
                  <span className="font-medium">Everyone on my network</span>
                  <span className="text-xs text-muted-foreground">
                    Phones and other computers can open it (listens on 0.0.0.0).
                  </span>
                </Label>
              </div>
              <div className="flex items-start gap-2">
                <RadioGroupItem value="custom" id="setup-access-custom" className="mt-1" />
                <Label htmlFor="setup-access-custom" className="flex flex-col gap-0.5 font-normal">
                  <span className="font-medium">A specific address</span>
                  <span className="text-xs text-muted-foreground">For example one network card&rsquo;s address.</span>
                </Label>
              </div>
            </RadioGroup>
            {form.access === "custom" && (
              <Input
                id="setup-server-name"
                aria-label="Address"
                className="mt-1"
                disabled={readOnly}
                value={form.name}
                autoComplete="off"
                onChange={(e) => set({ name: e.target.value })}
              />
            )}
            {exposed && (
              <>
                <p className={AMBER}>
                  The app&rsquo;s own pages have no password. Anyone who can reach this computer on the network can
                  generate audio and use the app; installing extensions and the launcher stay on this computer only.
                  There is no login. Turn this on only on a network you trust.
                </p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor="setup-allowed-hosts">Allowed host names</Label>
                  <Input
                    id="setup-allowed-hosts"
                    disabled={readOnly}
                    value={form.hosts}
                    placeholder="my-pc.local, tts.example.com"
                    autoComplete="off"
                    onChange={(e) => set({ hosts: e.target.value })}
                  />
                  <p className="text-xs text-muted-foreground">
                    Names or addresses people type to reach this computer, separated by commas. This computer&rsquo;s
                    own addresses are always accepted; any other name is refused.
                  </p>
                </div>
              </>
            )}
          </Option>

          <Option
            id="port"
            title="Port"
            keeps={`the app is at port ${DEFAULT_SERVER_PORT}.`}
            risk="a port that clashes with another program stops the app from starting."
            riskLabel="If you change it:"
          >
            <span className="text-xs text-muted-foreground">
              The one port the app is served on ({DEFAULT_SERVER_PORT} when empty). <code>server_port</code>
            </span>
            <Input
              id="setup-server-port"
              aria-label="Port"
              className="mt-1 w-32"
              inputMode="numeric"
              placeholder={String(DEFAULT_SERVER_PORT)}
              disabled={readOnly}
              value={form.port}
              onChange={(e) => set({ port: e.target.value.replace(/[^0-9]/g, "") })}
            />
          </Option>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="list-disc pl-5 text-xs text-destructive">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}

      <div className="sticky -bottom-6 -mx-6 -mb-6 flex flex-wrap items-center justify-end gap-2 border-t bg-background px-6 py-3">
        <span className="mr-auto text-xs text-muted-foreground">Changes take effect when the launcher is restarted.</span>
        <Button variant="outline" onClick={actions.later}>
          Later
        </Button>
        <Button variant="outline" onClick={actions.dismiss}>
          {changed ? "Dismiss without saving" : "Dismiss, keep the defaults"}
        </Button>
        {changed && !readOnly && (
          <Button onClick={() => void save()} disabled={busy || problems.length > 0}>
            {busy ? "Saving…" : "Save"}
          </Button>
        )}
      </div>
    </div>
  );
};
