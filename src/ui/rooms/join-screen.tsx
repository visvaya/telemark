import { useEffect, useId, useRef, useState, type SubmitEvent } from "react";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { useOnScreen } from "../use-on-screen";
import { FormButtons, FormProblem, PlayerNameField } from "./form-parts";
import { readRoomCode } from "../../multiplayer/room-rules";
import { playerNameProblem } from "./names";
import { useFormProblem } from "./use-form-problem";
const T = () => ROOMS_TEXT;

interface Props {
  initialCode: string;
  /** The number of the link that brought this code, changing for every new link. */
  linkSeq?: number | undefined;
  savedName: string;
  /** Starts the join; gives back what to say when it could not, or null when the screen leaves for the room. */
  onJoin: (code: string, name: string) => Promise<string | null>;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** Joining a room by its code: a code in any letters, and a name when the saved one is missing. */
export function JoinScreen({ initialCode, linkSeq, savedName, onJoin, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const onScreen = useOnScreen();
  const problemId = useId();
  const [name, setName] = useState(savedName);
  const { problem, problemText, problemRef, say: sayText, clear } = useFormProblem<"code" | "name">();
  const [codeState, setCodeState] = useState({ link: linkSeq, code: initialCode });
  const [focusLink, setFocusLink] = useState<number | undefined>(undefined);
  if (codeState.link !== linkSeq) {
    setCodeState({ link: linkSeq, code: initialCode });
    if (problem?.field === "code") {
      const hadFocus = document.activeElement instanceof HTMLElement && document.activeElement.id === problemId;
      clear();
      if (hadFocus) setFocusLink(linkSeq);
    }
  }
  const code = codeState.code;
  const setCode = (value: string) => setCodeState((now) => ({ ...now, code: value }));
  const [busy, setBusy] = useState(false);
  const needsName = playerNameProblem(savedName) !== null;
  useEntryFocus(headingRef, focusOnEntry);
  useEffect(() => {
    if (focusLink !== undefined) codeRef.current?.focus();
  }, [focusLink]);
  const say = (field: "code" | "name", text: string) => {
    sayText(text, field);
    (field === "code" ? codeRef : nameRef).current?.focus();
  };
  const typeName = (text: string) => {
    setName(text);
    if (problem?.field === "name") clear();
  };
  const submit = async (event: SubmitEvent) => {
    event.preventDefault();
    if (busy) return;
    const normal = readRoomCode(code);
    if (normal === null) {
      say("code", T().join.codeBad);
      return;
    }
    const nameProblem = needsName ? playerNameProblem(name) : null;
    if (nameProblem !== null) {
      say("name", nameProblem === "missing" ? T().make.nameMissing : T().make.badName);
      return;
    }
    setBusy(true);
    const failure = await onJoin(normal, needsName ? name.trim() : savedName);
    if (!onScreen.current) return;
    setBusy(false);
    if (failure !== null) say("code", failure);
  };

  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: T().players, value: T().mode.barValue }}
    >
      <form className="rooms-form" onSubmit={(event) => void submit(event)}>
        <h2 className="screen-subtitle">{T().mode.join}</h2>
        <label className="field">
          <span className="field-label">{T().join.codeLabel}</span>
          <input
            ref={codeRef}
            className="contest-name-input rooms-code-input"
            type="text"
            value={code}
            spellCheck={false}
            autoCorrect="off"
            autoComplete="off"
            autoCapitalize="characters"
            aria-required="true"
            aria-invalid={problem?.field === "code"}
            aria-describedby={problem?.field === "code" ? problemId : undefined}
            onChange={(event) => {
              setCode(event.currentTarget.value);
              if (problem?.field === "code") clear();
            }}
          />
        </label>
        {needsName && (
          <PlayerNameField
            inputRef={nameRef}
            label={T().yourName}
            value={name}
            invalid={problem?.field === "name"}
            describedBy={problem?.field === "name" ? problemId : undefined}
            onType={typeName}
          />
        )}
        <FormProblem id={problemId} text={problemText} noteRef={problemRef} />
        <FormButtons busy={busy} submit={T().join.submit} onBack={onBack} />
      </form>
    </ScreenFrame>
  );
}
