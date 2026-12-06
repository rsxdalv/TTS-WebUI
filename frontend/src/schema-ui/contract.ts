/**
 * The page contract this renderer implements: the format, the vocabulary, the
 * expression language and the checks all live in the @tts-webui/ui-json package
 * (frontend/packages/ui-json). This file is the one place the renderer reaches it.
 *
 * It imports by relative path because Vite has no alias for the package name yet
 * (tsconfig has one). When it does, only this file changes.
 */
export {
  ExprError,
  VOCABULARY,
  checkPageJson,
  compile,
  evaluate,
  hasHoles,
  isSafeUrl,
  parseExpr,
  parseTemplate,
  renderTemplate,
} from "../../packages/ui-json/src";
export type {
  Action,
  Diagnostic,
  EvalContext,
  Expr,
  Json,
  Node as PageNode,
  Page,
  TemplatePart,
} from "../../packages/ui-json/src";
