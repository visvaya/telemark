import type { messages } from "./locales/pl";

/** A part of the Polish catalog with any words in place of its own; keys, lengths and parameters stay. */
export type Translated<T> = T extends string
  ? string
  : T extends (...args: infer Args) => infer Result
    ? (...args: Args) => Translated<Result>
    : { readonly [Key in keyof T]: Translated<T[Key]> };

/** What the catalog of every language holds. */
export type Messages = Translated<typeof messages>;
