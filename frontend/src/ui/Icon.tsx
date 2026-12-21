const PATHS = {
  moon: <path d="M15.2 10.7A6.6 6.6 0 0 1 7.3 2.8a6.6 6.6 0 1 0 7.9 7.9Z" />,
  sun: (
    <>
      <circle cx="9" cy="9" r="3.4" />
      <path d="M9 1.2v1.6M9 15.2v1.6M1.2 9h1.6M15.2 9h1.6M3.5 3.5l1.1 1.1M13.4 13.4l1.1 1.1M3.5 14.5l1.1-1.1M13.4 4.6l1.1-1.1" />
    </>
  ),
  person: (
    <>
      <circle cx="9" cy="6" r="3.2" />
      <path d="M2.8 16c.6-3.2 3-4.8 6.2-4.8s5.6 1.6 6.2 4.8" />
    </>
  ),
  close: <path d="M4 4l10 10M14 4 4 14" />,
};

export function Icon({
  name,
  size = 20,
}: {
  name: keyof typeof PATHS;
  size?: number;
}) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}
