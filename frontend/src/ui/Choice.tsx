interface ChoiceProps<Value extends string | number> {
  label: string;
  value: Value | null;
  options: readonly { value: Value; name?: string }[];
  onChange: (value: Value) => void;
}

/** A row of keys where the chosen one stays pressed. */
export function Choice<Value extends string | number>({
  label,
  value,
  options,
  onChange,
}: ChoiceProps<Value>) {
  return (
    <div className="keys" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          type="button"
          key={option.value}
          aria-pressed={option.value === value}
          onClick={() => {
            onChange(option.value);
          }}
        >
          {option.name ?? option.value}
        </button>
      ))}
    </div>
  );
}

interface SwitchProps {
  label: string;
  hint: string;
  on: boolean;
  onChange: (on: boolean) => void;
  /** Only matters where the keyboard is drawn, so phones leave it out. */
  needsBoard?: boolean;
}

export function Switch({
  label,
  hint,
  on,
  onChange,
  needsBoard = false,
}: SwitchProps) {
  const id = `switch-${label.replaceAll(" ", "-")}`;
  return (
    <button
      type="button"
      className={needsBoard ? "option needs-board" : "option"}
      aria-pressed={on}
      aria-labelledby={id}
      aria-describedby={`${id}-hint`}
      onClick={() => {
        onChange(!on);
      }}
    >
      <span>
        <span id={id}>{label}</span>
        <small id={`${id}-hint`}>{hint}</small>
      </span>
      <span className="switch" aria-hidden="true" />
    </button>
  );
}
