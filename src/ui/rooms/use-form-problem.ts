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
 * `field` names the field the problem is about; it is null when none is named, as for an answer of the server.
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

/**
 * The name field of a room form, its error line and the text checked as the room would check it. A form with a
 * second field, the room's name, says what is wrong there with `say(text, "room")`; a line with no field, such as
 * the server's answer, goes as either field changes.
 */
export function useNameField(savedName: string) {
  const { problem, problemText, problemRef, say, clear } = useFormProblem<"name" | "room">();
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(savedName);
  const clearFor = (field: "name" | "room") => {
    if (problem === null || problem.field === null || problem.field === field) clear();
  };
  const typeName = (text: string) => {
    setName(text);
    clearFor("name");
  };
  /** The trimmed name when it may be used, or null after showing why it may not. */
  const checkedName = (): string | null => {
    const found = playerNameProblem(name);
    if (found === null) return name.trim();
    say(found === "missing" ? ROOMS_TEXT.make.nameMissing : ROOMS_TEXT.make.badName, "name");
    nameRef.current?.focus();
    return null;
  };
  return {
    name,
    nameRef,
    field: problem?.field ?? null,
    problemText,
    problemRef,
    say,
    clearFor,
    typeName,
    checkedName,
  };
}
