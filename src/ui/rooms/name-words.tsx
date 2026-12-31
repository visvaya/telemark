import { Fragment } from "react";
import { roomName } from "./room-name";

/**
 * A name with its number and role: a line breaks at a space first, and a word is divided only when no line holds it
 * whole.
 */
export function NameWords({ text }: { text: string }) {
  // A word is known by its place in the text.
  return Array.from(roomName(text).matchAll(/[^ ]+/gu), ({ 0: word, index }) => (
    <Fragment key={index}>
      {index > 0 && " "}
      <span className="rooms-word">{word}</span>
    </Fragment>
  ));
}
