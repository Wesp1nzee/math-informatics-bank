import type { State } from "../state";
export const alphabet = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
export function parse(digits: string, base: number) {
  if (!Number.isInteger(base) || base < 2 || base > 36)
    throw Error("Укажи основание от 2 до 36");
  if (!digits || digits.length > 128) throw Error("Введи от 1 до 128 цифр");
  let n = BigInt(0);
  for (const ch of digits) {
    const d = alphabet.indexOf(ch.toUpperCase());
    if (d < 0 || d >= base)
      throw Error("Цифра «" + ch + "» недопустима в системе с основанием " + base);
    n = n * BigInt(base) + BigInt(d);
  }
  return n;
}
export const repr = (n: bigint, base: number) => n.toString(base).toUpperCase();
export function divisions(n: bigint, to: number) {
  const rows = [];
  const b = BigInt(to);
  do {
    rows.push({ n: String(n), q: String(n / b), r: repr(n % b, to) });
    n /= b;
  } while (n > 0);
  return rows;
}
export function binary(a: bigint, operator: State["operation"], b: bigint) {
  switch (operator) {
    case "+":
      return a + b;
    case "−":
      return a - b;
    case "×":
      return a * b;
    case "XOR":
      return a ^ b;
    case "AND":
      return a & b;
    case "OR":
      return a | b;
  }
}
