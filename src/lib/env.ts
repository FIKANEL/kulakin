// A limit from the environment. Empty or mistyped values fall back to the default, so a typo never switches a limit off.
export function limitFromEnv(name: string, fallback: number) {
  const n = Number(process.env[name]);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}
