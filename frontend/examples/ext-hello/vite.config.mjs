import { defineAddon } from "../../ext-sdk/vite-preset.mjs";

export default defineAddon({ id: "hello", name: "Hello add-on", root: import.meta.dirname });
