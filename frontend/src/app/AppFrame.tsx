import { useEffect, useState } from "react";
import { Link, NavLink, Navigate, Route, Routes } from "react-router";

import { AccountPage } from "../features/account/AccountPage";
import { useAuth } from "../features/account/auth-context";
import { HistoryPage } from "../features/history/HistoryPage";
import { FirstStepsPage } from "../features/practice/FirstStepsPage";
import {
  loadTheme,
  saveTheme,
  type ThemeName,
} from "../features/typing/storage";
import { TypingPage } from "../features/typing/TypingPage";
import { Icon } from "../ui/Icon";
import { Logo } from "../ui/Logo";

export function AppFrame() {
  const [theme, setTheme] = useState<ThemeName>(loadTheme);
  const auth = useAuth();
  const account = auth.user?.username ?? "account";

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute(
        "content",
        getComputedStyle(document.documentElement)
          .getPropertyValue("--bg")
          .trim(),
      );
  }, [theme]);

  const changeTheme = (next: ThemeName) => {
    setTheme(next);
    saveTheme(next);
  };

  return (
    <div className="frame">
      <header className="site-header">
        <Link to="/" className="logo" aria-label="TypeThock home">
          <Logo />
        </Link>
        <nav aria-label="Primary navigation">
          <NavLink to="/" end>
            test
          </NavLink>
          <NavLink to="/history">history</NavLink>
          <button
            type="button"
            aria-label={theme === "sage" ? "Use dark theme" : "Use light theme"}
            onClick={() => {
              changeTheme(theme === "sage" ? "forest" : "sage");
            }}
          >
            <Icon name={theme === "sage" ? "moon" : "sun"} />
          </button>
          <NavLink to="/account" aria-label={account}>
            <span className="account-name">{account}</span>
            <span className="account-icon">
              <Icon name="person" />
            </span>
          </NavLink>
        </nav>
      </header>
      {auth.syncNotice === null ? null : (
        <p className="sync-notice" role="alert">
          {auth.syncNotice}{" "}
          <button
            type="button"
            className="text-button"
            onClick={auth.clearSyncNotice}
          >
            Dismiss
          </button>
        </p>
      )}
      <Routes>
        <Route path="/" element={<TypingPage />} />
        <Route path="/first-steps" element={<FirstStepsPage />} />
        <Route path="/history" element={<HistoryPage />} />
        <Route
          path="/account"
          element={<AccountPage theme={theme} onTheme={changeTheme} />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  );
}
