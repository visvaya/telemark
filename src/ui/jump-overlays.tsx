import { UI_TEXT } from "../text/ui-text";

const JS = () => UI_TEXT.jumpScreen;

interface ActionProps {
  /** In a competition or a challenge, the press goes on instead of jumping again. */
  onward: boolean;
  /** Whether a jump has ended that can be watched again. */
  replayAvailable: boolean;
  /** Whether a letter key does the same (a keyboard is in use and its shortcuts act). */
  keys: boolean;
  onAgain: () => void;
  onWatchReplay: () => void;
  onKeepLast?: (() => void) | undefined;
  /** Opens the list of hills; absent in a competition or a challenge. */
  onChangeHill?: (() => void) | undefined;
  /** Opens the pause menu; shown as a row of the actions on a phone on its side. */
  onPause?: (() => void) | undefined;
}

/** One hint after a jump: the key's letter on its plate, then what it does. */
function Hint(p: {
  hintKey?: string | undefined;
  text: string;
  main?: boolean;
  disabled?: boolean;
  onClick?: (() => void) | undefined;
}) {
  return (
    <button
      type="button"
      className={p.main === true ? "hint-button main-action" : "hint-button"}
      aria-disabled={p.disabled === true ? true : undefined}
      aria-keyshortcuts={p.hintKey}
      onClick={p.disabled === true ? undefined : p.onClick}
    >
      {p.hintKey !== undefined && <span className="hint-key">{p.hintKey}</span>}
      <span className="hint-text">{p.text}</span>
    </button>
  );
}

/**
 * The hints after a jump on a computer (white, with the key's letter) and on a phone on its side (yellow, over the
 * picture). A phone held upright shows them in its touch areas instead.
 */
export function AfterJumpHints(p: ActionProps & { touch: boolean }) {
  const mainKey = p.keys ? (p.onward ? "Enter" : "R") : undefined;
  const replayKey = p.keys ? "P" : undefined;
  const keepKey = p.keys && p.onKeepLast !== undefined ? "S" : undefined;
  return (
    <div className="after-jump-hints">
      <Hint main hintKey={mainKey} text={p.onward ? JS().continue : JS().again} onClick={p.onAgain} />
      <Hint
        hintKey={replayKey}
        text={UI_TEXT.hills.watchRecord}
        disabled={!p.replayAvailable}
        onClick={p.onWatchReplay}
      />
      {p.onKeepLast !== undefined && <Hint hintKey={keepKey} text={JS().replay.keepLast} onClick={p.onKeepLast} />}
      {p.onChangeHill !== undefined && <Hint text={JS().changeHill} onClick={p.onChangeHill} />}
      {p.touch && p.onPause !== undefined && <Hint text={JS().pauseTitle} onClick={p.onPause} />}
    </div>
  );
}
