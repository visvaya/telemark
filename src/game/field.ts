/** A property of an unknown value read from storage or a file, without assuming its type; undefined for a primitive, null or an array. */
export function field(v: unknown, key: string): unknown {
  return typeof v === "object" && v !== null && !Array.isArray(v) ? Reflect.get(v, key) : undefined;
}
