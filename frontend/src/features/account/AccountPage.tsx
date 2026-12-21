import {
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
  type SubmitEvent,
} from "react";

import { ApiError, downloadAccountExport } from "../../api/client";
import { clearThisDevice } from "../practice/practiceStore";
import type { ThemeName } from "../typing/storage";
import { useAuth } from "./auth-context";

const THEMES: readonly { id: ThemeName; name: string }[] = [
  { id: "sage", name: "Sage" },
  { id: "forest", name: "Forest" },
];
const PRIVACY =
  "Your scores are saved to your account. Weak keys stay on this device. Text you paste is never sent.";

function messageFor(error: unknown): string {
  if (error instanceof ApiError) {
    return error.message;
  }
  return "The account server is not answering. It may be waking up, which can take a few minutes. Try again soon.";
}

function stringField(data: FormData, name: string): string {
  const value = data.get(name);
  return typeof value === "string" ? value : "";
}

interface PasswordFieldProps {
  label: string;
  problem: string;
  minLength?: number;
  hint?: string;
}

function PasswordField({
  label,
  problem,
  minLength,
  hint,
}: PasswordFieldProps) {
  const id = useId();
  const [visible, setVisible] = useState(false);
  const describedBy = [
    problem === "" ? "" : `${id}-problem`,
    hint === undefined ? "" : `${id}-hint`,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="password">
        <input
          id={id}
          name="password"
          type={visible ? "text" : "password"}
          autoComplete="current-password"
          minLength={minLength}
          required
          aria-invalid={problem === "" ? undefined : true}
          aria-describedby={describedBy === "" ? undefined : describedBy}
        />
        <button
          type="button"
          aria-pressed={visible}
          aria-label={visible ? "Hide password" : "Show password"}
          onClick={() => {
            setVisible(!visible);
          }}
        >
          {visible ? "hide" : "show"}
        </button>
      </div>
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className="soft">
          {hint}
        </p>
      )}
      {problem === "" ? null : (
        <p id={`${id}-problem`} className="problem" role="alert">
          {problem}
        </p>
      )}
    </div>
  );
}

interface AccountPageProps {
  theme: ThemeName;
  onTheme: (theme: ThemeName) => void;
}

export function AccountPage({ theme, onTheme }: AccountPageProps) {
  const auth = useAuth();
  if (auth.status === "loading") {
    return (
      <main className="page account-page">
        <h1 className="sr-only">Account</h1>
        <p className="soft" role="status">
          Checking this browser…
        </p>
      </main>
    );
  }
  return auth.user === null ? (
    <SignIn offline={auth.status === "offline"} />
  ) : (
    <SignedIn username={auth.user.username} theme={theme} onTheme={onTheme} />
  );
}

function SignIn({ offline }: { offline: boolean }) {
  const auth = useAuth();
  const [busy, setBusy] = useState<"" | "signIn" | "register">("");
  const [problem, setProblem] = useState("");

  const submit = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const { submitter } = event.nativeEvent;
    const creating =
      submitter instanceof HTMLButtonElement && submitter.value === "register";
    const data = new FormData(event.currentTarget);
    const username = stringField(data, "username");
    const password = stringField(data, "password");
    setBusy(creating ? "register" : "signIn");
    setProblem("");
    try {
      if (creating) await auth.register(username, password);
      else await auth.signIn(username, password);
    } catch (caught) {
      setProblem(messageFor(caught));
      setBusy("");
    }
  };

  return (
    <main className="page account-page sign-in">
      <div>
        <h1>Keep your progress on every device</h1>
        <p className="lead soft">
          You never need an account to type. {PRIVACY}
        </p>
      </div>
      <div>
        {offline ? (
          <p className="sign-in-offline" role="status">
            <strong>The account server is waking up.</strong>{" "}
            <span className="soft">
              This can take a few minutes. Everything you type is still saved on
              this device.
            </span>{" "}
            <button
              type="button"
              className="text-button"
              onClick={() => void auth.retry()}
            >
              Try again
            </button>
          </p>
        ) : null}
        <form className="account-form" onSubmit={(event) => void submit(event)}>
          <label className="field">
            Username
            <input
              name="username"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              minLength={3}
              maxLength={24}
              pattern="[A-Za-z0-9_]+"
              title="Letters, numbers, and underscores"
              required
            />
          </label>
          <PasswordField
            label="Password"
            minLength={12}
            problem={problem}
            hint="12 or more characters."
          />
          <div className="account-actions">
            <button
              type="submit"
              className="button button--main"
              disabled={busy !== ""}
            >
              {busy === "signIn" ? "signing in…" : "sign in"}
            </button>
            <button
              type="submit"
              className="button"
              name="action"
              value="register"
              disabled={busy !== ""}
            >
              {busy === "register" ? "creating…" : "create account"}
            </button>
          </div>
        </form>
      </div>
      <ClearDevice />
    </main>
  );
}

interface RowProps {
  title: string;
  note: string;
  level?: "h2" | "h3";
  children?: ReactNode;
}

function Row({ title, note, level: Heading = "h3", children }: RowProps) {
  return (
    <div className="account-row">
      <div>
        <Heading>{title}</Heading>
        <p className="soft">{note}</p>
      </div>
      {children}
    </div>
  );
}

/** Asks once before removing anything that cannot come back. */
function ClearDevice() {
  const auth = useAuth();
  const signedIn = auth.user !== null;
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const keepRef = useRef<HTMLButtonElement>(null);
  const clearRef = useRef<HTMLButtonElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (asking) keepRef.current?.focus();
    else if (asked.current) clearRef.current?.focus();
    asked.current = asking;
  }, [asking]);

  const clear = async () => {
    setBusy(true);
    setProblem("");
    try {
      // Someone still signed in would leave their account to the next person.
      if (signedIn) await auth.signOut();
      clearThisDevice();
      window.location.assign("/");
    } catch {
      setProblem(
        "The account server did not answer, so you are still signed in and nothing was cleared. Try again soon.",
      );
      setBusy(false);
    }
  };

  return (
    <Row
      title="Clear this device"
      level={signedIn ? "h3" : "h2"}
      note={`${signedIn ? "Signs you out, then removes" : "Removes"} results, weak keys, and settings saved in this browser. Good for shared computers.`}
    >
      {problem === "" ? null : (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      {asking ? (
        <div className="button-row">
          <button
            ref={keepRef}
            type="button"
            className="button"
            onClick={() => {
              setAsking(false);
            }}
          >
            keep it
          </button>
          <button
            type="button"
            className="button button--danger"
            disabled={busy}
            onClick={() => void clear()}
          >
            {busy ? "clearing…" : "clear everything"}
          </button>
        </div>
      ) : (
        <button
          ref={clearRef}
          type="button"
          className="button"
          onClick={() => {
            setAsking(true);
          }}
        >
          clear
        </button>
      )}
    </Row>
  );
}

interface SignedInProps extends AccountPageProps {
  username: string;
}

function SignedIn({ username, theme, onTheme }: SignedInProps) {
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteProblem, setDeleteProblem] = useState("");

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setProblem("");
    try {
      await work();
    } catch (caught) {
      setProblem(messageFor(caught));
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    const { blob, filename } = await downloadAccountExport();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    link.click();
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 1_000);
  };

  const remove = async (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault();
    const password = stringField(new FormData(event.currentTarget), "password");
    setBusy(true);
    setDeleteProblem("");
    try {
      await auth.deleteAccount(password);
    } catch (caught) {
      setDeleteProblem(messageFor(caught));
      setBusy(false);
    }
  };

  return (
    <main className="page account-page signed-in">
      <h1>{username}</h1>
      <h2>Theme</h2>
      <div className="theme-choices" role="group" aria-label="Theme">
        {THEMES.map(({ id, name }) => (
          <button
            type="button"
            key={id}
            aria-pressed={theme === id}
            onClick={() => {
              onTheme(id);
            }}
          >
            <span className="theme-sample" data-theme={id} aria-hidden="true">
              <span>
                <b>soft </b>thock
              </span>
            </span>
            {name}
            {theme === id ? " ✓ in use" : ""}
          </button>
        ))}
      </div>
      <h2>Your data</h2>
      <p className="soft">{PRIVACY}</p>
      {problem === "" ? null : (
        <p className="problem" role="alert">
          {problem}
        </p>
      )}
      <Row title="Download a copy" note="Every result, in a file you can keep.">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void run(download)}
        >
          download
        </button>
      </Row>
      <Row title="Sign out" note="Your results stay saved.">
        <button
          type="button"
          className="button"
          disabled={busy}
          onClick={() => void run(() => auth.signOut())}
        >
          sign out
        </button>
      </Row>
      <ClearDevice />
      <Row
        title="Delete account"
        note="Removes the account and all its results for good."
      >
        {deleting ? null : (
          <button
            type="button"
            className="button button--danger"
            disabled={busy}
            onClick={() => {
              setDeleting(true);
            }}
          >
            delete
          </button>
        )}
      </Row>
      {deleting ? (
        <form
          className="account-form delete-form"
          onSubmit={(event) => void remove(event)}
        >
          <p>
            <strong>Delete {username} and every result?</strong>{" "}
            <span className="soft">This cannot be undone.</span>
          </p>
          <PasswordField label="Your password" problem={deleteProblem} />
          <div className="button-row">
            <button
              type="button"
              className="button button--main"
              disabled={busy}
              onClick={() => {
                setDeleting(false);
                setDeleteProblem("");
              }}
            >
              keep my account
            </button>
            <button
              type="submit"
              className="button button--danger"
              disabled={busy}
            >
              {busy ? "deleting…" : "delete for good"}
            </button>
          </div>
        </form>
      ) : null}
    </main>
  );
}
