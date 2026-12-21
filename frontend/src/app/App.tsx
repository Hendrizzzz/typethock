import { useEffect, useState } from "react";
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
} from "react-router";

import { HistoryPage } from "../features/history/HistoryPage";
import {
  loadTheme,
  saveTheme,
  type ThemeName,
} from "../features/typing/storage";
import { AccountDialog } from "../features/account/AccountDialog";
import { AuthProvider } from "../features/account/AuthProvider";
import { useAuth } from "../features/account/auth-context";
import { TypingPage } from "../features/typing/TypingPage";

const THEMES: readonly ThemeName[] = ["paper", "nocturne", "tide"];

/** Sun for the light theme, moon for the darkest, half disc for the softer dark. */
function ThemeIcon({ theme }: { theme: ThemeName }) {
  return (
    <svg className="icon" aria-hidden="true" viewBox="0 0 24 24">
      {theme === "paper" ? (
        <>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" />
        </>
      ) : theme === "nocturne" ? (
        <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z" />
      ) : (
        <>
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 3.5a8.5 8.5 0 0 1 0 17z" fill="currentColor" />
        </>
      )}
    </svg>
  );
}

function AppFrame() {
  const [theme, setTheme] = useState<ThemeName>(loadTheme);
  const [accountOpen, setAccountOpen] = useState(false);
  const auth = useAuth();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    saveTheme(theme);
    const themeColor = getComputedStyle(document.documentElement)
      .getPropertyValue("--canvas")
      .trim();
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", themeColor);
  }, [theme]);

  const cycleTheme = () => {
    const index = THEMES.indexOf(theme);
    setTheme(THEMES[(index + 1) % THEMES.length] ?? "nocturne");
  };

  return (
    <div className="app-frame">
      <header className="site-header">
        <Link to="/" className="wordmark" aria-label="TypeThock home">
          <span>TypeThock</span>
        </Link>
        <nav aria-label="Primary navigation">
          <NavLink to="/" end>test</NavLink>
          <NavLink to="/history">history</NavLink>
          <button
            type="button"
            className="theme-trigger"
            onClick={cycleTheme}
            aria-label={`Theme: ${theme}. Change theme.`}
            title={`Theme: ${theme}. Click to change.`}
          >
            <ThemeIcon theme={theme} />
            <span className="sr-only">{theme}</span>
          </button>
          <button
            type="button"
            className="account-trigger"
            onClick={() => setAccountOpen(true)}
            aria-haspopup="dialog"
          >
            {auth.user?.username ?? "account"}
          </button>
        </nav>
      </header>
      <div
        className="sync-notice"
        role={auth.syncNotice === null ? undefined : "alert"}
        hidden={auth.syncNotice === null}
      >
        <span>{auth.syncNotice}</span>
        <button type="button" onClick={auth.clearSyncNotice}>
          dismiss
        </button>
      </div>
      <Routes>
        <Route path="/" element={<TypingPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} />
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppFrame />
      </AuthProvider>
    </BrowserRouter>
  );
}
