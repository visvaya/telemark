import { useEffect, useRef, useState } from "react";
import { ROOMS_TEXT } from "../../text/ui-text";
import { playerNameProblem } from "./names";

interface ProblemState<Field extends string> {
  readonly field: Field | null;
  readonly text: string;
  readonly seq: number;
}

/**
 * The line under a form that says what went wrong, focused as it appears, and cleared when its field changes.
 * `field` names the field the problem is about, or null when the form has one field.
 */
export function useFormProblem<Field extends string = never>() {
  const problemRef = useRef<HTMLParagraphElement>(null);
  const [problem, setProblem] = useState<ProblemState<Field> | null>(null);
  const seq = useRef(0);
  useEffect(() => {
    if (problem !== null) problemRef.current?.focus();
  }, [problem]);
  const say = (text: string, field?: Field) => {
    seq.current += 1;
    setProblem({ field: field ?? null, text, seq: seq.current });
  };
  const clear = () => {
    setProblem(null);
  };
  return { problem, problemText: problem?.text ?? null, problemRef, say, clear };
}

/** The name field of a room form, its error line and the text checked as the room would check it. */
export function useNameField(savedName: string) {
  const { problem, problemText, problemRef, say, clear } = useFormProblem();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(savedName);
  const typeName = (text: string) => {
    setName(text);
    clear();
  };
  /** The trimmed name when it may be used, or null after showing why it may not. */
  const checkedName = (): string | null => {
    const found = playerNameProblem(name);
    if (found === null) return name.trim();
    say(found === "missing" ? ROOMS_TEXT.make.nameMissing : ROOMS_TEXT.make.badName);
    nameRef.current?.focus();
    return null;
  };
  return { name, nameRef, problem, problemText, problemRef, say, typeName, checkedName };
}
