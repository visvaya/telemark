import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UI_TEXT } from "../text/ui-text";
import { formatDistance } from "./number-text";
import { RecordBand } from "./record-band";

const band = (props: Parameters<typeof RecordBand>[0]) => renderToStaticMarkup(createElement(RecordBand, props));

describe("the band of a new record", () => {
  it("names the old record and its author above the result bar", () => {
    const shown = band({ recordSave: "saved", previousRecordM: 94, previousRecordHolder: "HANIA" });
    expect(shown).toContain(`class="record-band"`);
    expect(shown).toContain(UI_TEXT.hud.newRecord);
    expect(shown).toContain(UI_TEXT.hud.recordOld(formatDistance(94, false), "HANIA"));
    expect(shown).toContain(`role="status"`);
  });

  it("reads a player kept by number in the language of the moment", () => {
    const shown = band({ recordSave: "saved", previousRecordM: 94, previousRecordHolder: 1 });
    expect(shown).toContain(UI_TEXT.hud.recordOld(formatDistance(94, false), UI_TEXT.competition.playerName(1)));
  });

  it("says when the record could not be stored", () => {
    for (const recordSave of ["failed", "visit"] as const) {
      const shown = band({ recordSave, previousRecordM: 94, previousRecordHolder: "HANIA" });
      expect(shown).toContain(UI_TEXT.hud.recordSave[recordSave]);
      expect(shown).not.toContain("HANIA");
    }
  });

  it("stands with only its first line when the hill had no old record", () => {
    const shown = band({ recordSave: null, previousRecordM: null, previousRecordHolder: null });
    expect(shown).toContain(UI_TEXT.hud.newRecord);
    expect(shown).not.toContain("record-band-old");
    // Both texts carry the blink class.
    expect(shown.match(/record-band-line/g)).toHaveLength(1);
  });
});
