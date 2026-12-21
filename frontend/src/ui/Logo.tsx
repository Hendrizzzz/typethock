import { LOGO_CAP, LOGO_REST, LOGO_T } from "./logoPaths";

export function Logo() {
  return (
    <>
      <svg className="logo-key" aria-hidden="true" viewBox="0 0 32 32">
        <rect y="1" width="32" height="31" rx="8" fill="#b5862a" />
        <rect width="32" height="27" rx="7.5" fill="#f4c95f" />
        <path fill="#1b372f" d={LOGO_CAP} />
      </svg>
      <svg
        className="logo-word"
        aria-hidden="true"
        viewBox="0 0 681 137"
        fill="currentColor"
      >
        <path d={LOGO_T} />
        <path d={LOGO_REST} />
        <path transform="translate(293 0)" d={LOGO_T} />
      </svg>
    </>
  );
}
