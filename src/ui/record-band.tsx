import type { RecordSave } from "../render/jump-view";
import { UI_TEXT } from "../text/ui-text";
import { formatDistance } from "./number-text";

interface Props {
  /** How storing the record went; null while the jump is a replay, which stores nothing. */
  recordSave: RecordSave | null;
  /** The record this jump beat, in metres, and who held it. */
  previousRecordM: number | null;
  previousRecordHolder: string | number | null;
}

/** Who held the old record, as the band names them. */
function authorOf(holder: string | number | null): string {
  if (holder === null) return "";
  return typeof holder === "number" ? UI_TEXT.competition.playerName(holder) : holder;
}

/** The band above the result bar of a new record: what beat the old one, and whether it could be stored. */
export function RecordBand({ recordSave, previousRecordM, previousRecordHolder }: Props) {
  const second =
    recordSave === "failed" || recordSave === "visit"
      ? UI_TEXT.hud.recordSave[recordSave]
      : previousRecordM === null
        ? ""
        : UI_TEXT.hud.recordOld(formatDistance(previousRecordM, false), authorOf(previousRecordHolder));
  return (
    <div className="record-band" role="status">
      <span className="record-band-line record-band-title">{UI_TEXT.hud.newRecord}</span>
      {second !== "" && <span className="record-band-line record-band-old">{second}</span>}
    </div>
  );
}
