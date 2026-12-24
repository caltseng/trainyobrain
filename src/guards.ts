export function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function isKey<T extends object>(value: unknown, choices: T): value is keyof T & string {
  return typeof value === 'string' && Object.hasOwn(choices, value);
}
