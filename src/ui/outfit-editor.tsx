import { useEffect, useId, useMemo, useRef, useState } from "react";
import { OWN_HILLS } from "../game/hill-choice";
import { OUTFIT_PARTS, type Outfit, type OutfitPart } from "../game/outfit";
import { previewFlightState } from "../game/outfit-preview";
import { FrameBuffer } from "../render/frame-buffer";
import { drawJumperPreview } from "../render/jump-view";
import { OUTFIT_SWATCHES } from "../render/palette";
import { UI_TEXT } from "../text/ui-text";
import { TeamMarker } from "./team-marker";

const PREVIEW_WIDTH_PX = 84;
const PREVIEW_HEIGHT_PX = 48;

const SWATCHES = OUTFIT_SWATCHES.map((rgb, i) => ({ rgb, i }));

function css([r, g, b]: readonly [number, number, number]): string {
  return `rgb(${r} ${g} ${b})`;
}

interface Props {
  outfit: Outfit;
  onChange: (outfit: Outfit) => void;
  /** The name of a colour swatch; the colour's own name by default, as on the outfit screen. */
  swatchLabel?: (part: OutfitPart, colour: number) => string;
  /** The name of the preview picture. */
  previewLabel?: string;
  /** Whether the part chosen carries the screen's cursor frame (the screen itself; not an editor inside another). */
  mainAction?: boolean;
  /** A note under the preview, shown on the screen of its own. */
  note?: string;
}

/**
 * The five parts of an outfit, the chosen one's twelve colours in two rows of six, and the preview of the jumper.
 * The colours are radio buttons of the chosen part, so the keyboard and a screen reader choose them as any group.
 */
export function OutfitEditor({ outfit, onChange, swatchLabel, previewLabel, mainAction = false, note }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [part, setPart] = useState<OutfitPart>(OUTFIT_PARTS[0]);
  const group = useId();
  const hill = OWN_HILLS[0];
  const flight = useMemo(() => (hill ? previewFlightState(hill) : null), [hill]);

  useEffect(() => {
    const ctx = canvasRef.current?.getContext("2d");
    if (!ctx || !hill || !flight) return;
    const fb = new FrameBuffer(PREVIEW_WIDTH_PX, PREVIEW_HEIGHT_PX);
    drawJumperPreview(fb, { hill, state: flight, outfit });
    ctx.putImageData(new ImageData(fb.bytes, PREVIEW_WIDTH_PX, PREVIEW_HEIGHT_PX), 0, 0);
  }, [hill, flight, outfit]);

  const swatchName = (which: OutfitPart, i: number): string =>
    swatchLabel?.(which, i) ?? UI_TEXT.outfit.swatch[i] ?? "";
  const chosen = outfit[part];
  return (
    <div className="outfit-editor">
      <div className="outfit-controls">
        <div className="outfit-parts">
          {OUTFIT_PARTS.map((each) => {
            const rgb = OUTFIT_SWATCHES[outfit[each]];
            const classes = ["row", "outfit-part"];
            if (each === part) classes.push("outfit-part-chosen");
            if (mainAction && each === part) classes.push("main-action");
            return (
              <button
                key={each}
                type="button"
                className={classes.join(" ")}
                aria-pressed={each === part}
                onClick={() => setPart(each)}
              >
                <span className="row-main">
                  <span
                    className="outfit-part-colour"
                    style={rgb === undefined ? undefined : { background: css(rgb) }}
                    aria-hidden="true"
                  />
                  <span>{UI_TEXT.outfit.part[each]}</span>
                  <TeamMarker />
                </span>
                <span className="row-value">{UI_TEXT.outfit.swatch[outfit[each]] ?? ""}</span>
              </button>
            );
          })}
        </div>
        <fieldset className="outfit-colours" aria-label={UI_TEXT.outfit.colourOf(UI_TEXT.outfit.part[part])}>
          <div className="swatches">
            {SWATCHES.map(({ rgb, i }) => (
              <label
                key={i}
                className={chosen === i ? "swatch swatch-chosen" : "swatch"}
                style={{ background: css(rgb) }}
              >
                <input
                  type="radio"
                  className="sr-only"
                  name={`${group}-${part}`}
                  checked={chosen === i}
                  onChange={() => onChange({ ...outfit, [part]: i })}
                />
                <span className="sr-only">{swatchName(part, i)}</span>
                {chosen === i && <span className="swatch-inside" aria-hidden="true" />}
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <div className="outfit-preview-block">
        <canvas
          ref={canvasRef}
          className="outfit-preview"
          width={PREVIEW_WIDTH_PX}
          height={PREVIEW_HEIGHT_PX}
          role="img"
          aria-label={previewLabel ?? UI_TEXT.outfit.preview}
        />
        {note !== undefined && <p className="note outfit-note">{note}</p>}
      </div>
    </div>
  );
}
