import { useId, useRef, useState, type SubmitEvent } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { useOnScreen } from "../use-on-screen";
import { FormButtons, FormProblem, PlayerNameField } from "./form-parts";
import { useNameField } from "./use-form-problem";
const T = () => ROOMS_TEXT;

/** The player's name before joining a listed room, when the saved challenge has none yet. */
export function NamePromptScreen({
  savedName,
  onJoin,
  onBack,
  focusOnEntry,
}: {
  savedName: string;
  onJoin: (name: string) => Promise<string | null>;
  onBack: () => void;
  focusOnEntry: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onScreen = useOnScreen();
  const problemId = useId();
  const { name, nameRef, problem, problemText, problemRef, say, typeName, checkedName } = useNameField(savedName);
  const [busy, setBusy] = useState(false);
  useEntryFocus(headingRef, focusOnEntry);
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const checked = checkedName();
    if (checked === null) return;
    setBusy(true);
    const failure = await onJoin(checked);
    if (!onScreen.current) return;
    setBusy(false);
    if (failure !== null) say(failure);
  };
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} headingRef={headingRef}>
      <form className="rooms-form" onSubmit={(event) => void submit(event)}>
        <h2 className="screen-subtitle">{T().join.byList}</h2>
        <PlayerNameField
          inputRef={nameRef}
          label={T().yourName}
          value={name}
          invalid={problem !== null}
          describedBy={problem === null ? undefined : problemId}
          onType={typeName}
        />
        <FormProblem id={problemId} text={problemText} noteRef={problemRef} />
        <FormButtons busy={busy} submit={T().join.submit} onBack={onBack} />
      </form>
    </ScreenFrame>
  );
}
