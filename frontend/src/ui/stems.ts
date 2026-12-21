/** One key seen from the side: a dished cap on a stem, the T of the logo. */
export function stemPath(
  x: number,
  top: number,
  base: number,
  width: number,
): string {
  const cap = width * 0.26;
  const stem = width * 0.12;
  const y = Math.min(top, base - cap);
  const n = (value: number): string => value.toFixed(1);
  return [
    `M${n(x - width * 0.42)} ${n(y)}`,
    `Q${n(x)} ${n(y + cap * 0.12)} ${n(x + width * 0.42)} ${n(y)}`,
    `L${n(x + width / 2)} ${n(y + cap)}`,
    `H${n(x + stem)}V${n(base)}H${n(x - stem)}V${n(y + cap)}`,
    `H${n(x - width / 2)}Z`,
  ].join("");
}
