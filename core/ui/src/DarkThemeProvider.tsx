import {
  useState,
  useEffect,
  createContext,
  useContext,
  ReactNode,
} from "react";

type Theme = "light" | "dark" | "system";

function getEffectiveTheme(theme: Theme): boolean {
  if (theme === "dark") return true;
  if (theme === "light") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

interface DarkThemeContextType {
  theme: Theme;
  setTheme: (t: Theme) => void;
  isDark: boolean;
}

const DarkThemeContext = createContext<DarkThemeContextType | null>(null);

export function DarkThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(
    () => (localStorage.getItem("theme") as Theme) || "system",
  );
  const [isDark, setIsDark] = useState(() => getEffectiveTheme(theme));

  useEffect(() => {
    const apply = (dark: boolean) => {
      document.documentElement.classList.toggle("dark", dark);
      setIsDark(dark);
    };
    apply(getEffectiveTheme(theme));

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => apply(getEffectiveTheme("system"));
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme]);

  const setThemeAndPersist = (t: Theme) => {
    localStorage.setItem("theme", t);
    setTheme(t);
  };

  return (
    <DarkThemeContext.Provider
      value={{ theme, setTheme: setThemeAndPersist, isDark }}
    >
      {children}
    </DarkThemeContext.Provider>
  );
}

export function ThemeToggle() {
  const ctx = useContext(DarkThemeContext);
  if (!ctx)
    throw new Error("ThemeToggle must be used within DarkThemeProvider");
  const { theme, setTheme } = ctx;

  const options: { value: Theme; label: string; path: string; on: string }[] = [
    {
      value: "light",
      label: "Light mode",
      on: "text-amber-600",
      path: "M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z",
    },
    {
      value: "dark",
      label: "Dark mode",
      on: "text-indigo-600 dark:text-indigo-300",
      path: "M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z",
    },
    {
      value: "system",
      label: "System theme",
      on: "text-gray-800 dark:text-gray-200",
      path: "M9 17.25v1.007a3 3 0 0 1-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0 1 15 18.257V17.25m6-12V15a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 15V5.25m18 0A2.25 2.25 0 0 0 18.75 3H5.25A2.25 2.25 0 0 0 3 5.25m18 0V12a2.25 2.25 0 0 1-2.25 2.25H5.25A2.25 2.25 0 0 1 3 12V5.25",
    },
  ];

  return (
    <div className="flex items-center gap-1 bg-gray-200 dark:bg-gray-800 rounded-lg p-1" role="group" aria-label="Theme">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => setTheme(o.value)}
          aria-pressed={theme === o.value}
          aria-label={o.label}
          title={o.label}
          className={`p-1.5 rounded cursor-pointer transition-colors ${theme === o.value ? `bg-white dark:bg-gray-700 shadow-sm ${o.on}` : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-gray-200"}`}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d={o.path} />
          </svg>
        </button>
      ))}
    </div>
  );
}

export function useDarkTheme() {
  const ctx = useContext(DarkThemeContext);
  if (!ctx)
    throw new Error("useDarkTheme must be used within DarkThemeProvider");
  return ctx;
}
