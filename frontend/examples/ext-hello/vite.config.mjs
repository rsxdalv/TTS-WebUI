import { defineAddon } from "../../ext-sdk/vite-preset.mjs";

export default defineAddon({ id: "hello", root: import.meta.dirname });
