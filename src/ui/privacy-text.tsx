import { UI_TEXT } from "../text/ui-text";
import { typeset } from "./typeset";

/** The whole text about the player's data, on the screen about the game and under the questions. */
export function PrivacyText() {
  return (
    <div className="privacy-text">
      {UI_TEXT.about.privacy.paragraphs.map((paragraph) => (
        <p key={paragraph}>{typeset(paragraph)}</p>
      ))}
    </div>
  );
}
