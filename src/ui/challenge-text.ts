import { UI_TEXT } from "../text/ui-text";
import type { StartFailure } from "./use-challenge";

const T = () => UI_TEXT.challenge;

/** What is said of a start or a name change that failed. */
export function failureText(error: StartFailure): string {
  if (error === "pendingFirst") return T().pendingFirst;
  if (error === "badName") return T().badName;
  const { errors } = T();
  if (error === "offline" || error === "tooMany" || error === "otherRevision") return errors[error];
  return error === "dayFull" || error === "dayOver" ? errors[error] : errors.failed;
}
