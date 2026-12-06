import { describe, expect, it } from "vitest";
import {
  accessOf,
  isDefaultSettings,
  securityBody,
  securityFormOf,
  securityProblems,
  type Settings,
} from "./serverSettingsModel";

const defaults: Settings = {
  server_name: "",
  server_port: null,
  ssl_keyfile: "",
  ssl_certfile: "",
  ssl_verify: null,
  auth_users: [],
  ssl_keyfile_password_set: false,
  allowed_hosts: [],
  control_port: 7999,
  control_loopback_only: true,
  block_privileged_on_main: true,
  block_add_ons_on_control: true,
  env_locked: false,
};

describe("server settings model", () => {
  it("reads the access choice from server_name", () => {
    expect(accessOf("")).toBe("local");
    expect(accessOf(" localhost ")).toBe("local");
    expect(accessOf("0.0.0.0")).toBe("network");
    expect(accessOf("192.168.1.5")).toBe("custom");
  });

  it("sends nothing when nothing changed", () => {
    expect(securityBody(securityFormOf(defaults), defaults)).toEqual({});
    expect(securityProblems(securityFormOf(defaults), defaults)).toEqual([]);
  });

  it("sends only what changed", () => {
    const f = { ...securityFormOf(defaults), controlLocal: false, name: "0.0.0.0", access: "network" as const };
    expect(securityBody(f, defaults)).toEqual({ control_loopback_only: false, server_name: "0.0.0.0" });
  });

  it("empty ports mean the defaults and do not count as a change", () => {
    const f = { ...securityFormOf(defaults), controlPort: "", port: "" };
    expect(securityBody(f, defaults)).toEqual({});
  });

  it("refuses bad ports, a clash and bad host names", () => {
    const base = securityFormOf(defaults);
    expect(securityProblems({ ...base, port: "70000" }, defaults)).toHaveLength(1);
    expect(securityProblems({ ...base, controlPort: "7770" }, defaults)).toContain(
      "The control port must differ from the port the app is served on.",
    );
    expect(securityProblems({ ...base, hosts: "a.local:80" }, defaults)).toHaveLength(1);
    expect(securityProblems({ ...base, access: "custom", name: "" }, defaults)).toContain("Enter the address to listen on.");
  });

  it("knows an install nobody configured", () => {
    expect(isDefaultSettings(defaults)).toBe(true);
    expect(isDefaultSettings({ ...defaults, server_port: 7770 })).toBe(true);
    expect(isDefaultSettings({ ...defaults, server_name: "0.0.0.0" })).toBe(false);
    expect(isDefaultSettings({ ...defaults, control_port: 8000 })).toBe(false);
    expect(isDefaultSettings({ ...defaults, block_privileged_on_main: false })).toBe(false);
    expect(isDefaultSettings({ ...defaults, ssl_keyfile: "k.pem" })).toBe(false);
    expect(isDefaultSettings({ ...defaults, allowed_hosts: ["a.local"] })).toBe(false);
  });
});
