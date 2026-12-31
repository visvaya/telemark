import type { ReactNode } from "react";
import { heldNote } from "./held-veil";
import { AfterJumpHints } from "./jump-overlays";
import { KeepNote } from "./jump-screen-view";
import { RecordBand } from "./record-band";
import { ScreenNote } from "./screen-note";
import type { JumpDerivedView, JumpSetupView, Props } from "./jump-screen";

/** The notes under the picture, the parts drawn over it and where the room's plate goes. */
export function screenParts(p: { props: Props; s: JumpSetupView; d: JumpDerivedView }): {
  notes: ReactNode;
  overlays: ReactNode;
  notesInTouch: boolean;
  heldInTouch: boolean;
  keepNoteText: string;
  screenNoteText: string;
} {
  const { menu, replay, status, touch, landscape, phone, steering, cpu } = p.s;
  const { d, props } = p;
  const notesInTouch = touch && replay === null;
  const heldInTouch = d.waiting && notesInTouch && !landscape;
  const screenNoteText = menu.menuOpen ? "" : d.screenNote;
  const keepNoteText = menu.menuOpen ? "" : d.keepLast.keepNote;
  const roomOverlay = !menu.menuOpen && props.covered !== true ? props.view?.overlay : null;
  const plateInTouch = touch && replay === null && !landscape && phone;
  const notes = (
    <>
      {plateInTouch && roomOverlay}
      <ScreenNote text={screenNoteText} />
      <KeepNote text={keepNoteText} />
      {heldInTouch && <p className="held-note">{heldNote(touch)}</p>}
    </>
  );
  const overlays = (
    <>
      {!plateInTouch && roomOverlay}
      {status.finished && status.newRecord && (
        <RecordBand
          recordSave={replay === null && !cpu ? props.recordSave : null}
          previousRecordM={status.previousRecordM}
          previousRecordHolder={status.previousRecordHolder}
        />
      )}
      {d.showHints && (
        <AfterJumpHints
          touch={touch}
          {...d.actions}
          onPause={steering.controls === "touch" && landscape ? menu.openMenu : undefined}
        />
      )}
    </>
  );
  return { notes, overlays, notesInTouch, heldInTouch, keepNoteText, screenNoteText };
}
