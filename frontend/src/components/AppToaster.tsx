import { Toaster } from "sonner";
import { useTheme } from "../lib/theme";

/**
 * The one toaster of the app, mounted by main.tsx: pages show a message with sonner's `toast`.
 * `pointer-events-auto`: an open dialog turns pointer events off on <body>, and a toast lies over it.
 */
export const AppToaster = () => {
  const { theme } = useTheme();
  return <Toaster theme={theme} richColors closeButton position="bottom-right" className="pointer-events-auto" />;
};
