/// <reference path="../node_modules/vite/types/importMeta.d.ts" />
// A path, not types="vite/types/importMeta.d.ts": TypeScript lower-cases a types name, and on Linux no such file exists.

interface ImportMetaEnv {}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/**
 * An imported image file is `{ src, width, height }`: the icon components read
 * the size from it. The svgAsAsset plugin in vite.config.ts builds that
 * object for `.svg` files.
 */
declare module "*.svg" {
  const image: { src: string; width: number; height: number };
  export default image;
}
