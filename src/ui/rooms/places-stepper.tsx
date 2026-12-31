import { StepperRow } from "../settings-rows";
import { ROOMS_TEXT } from "../../text/ui-text";
const P = () => ROOMS_TEXT.places;

/** The number of places of a room, between the fewest and the most, never below the players in it. */
export function PlacesStepper({
  places,
  min,
  max,
  onStep,
}: {
  places: number;
  min: number;
  max: number;
  onStep: (by: -1 | 1) => void;
}) {
  const step = (by: -1 | 1) => {
    const next = places + by;
    if (next < min || next > max) return;
    onStep(by);
  };
  return (
    <div className="row rooms-stepper-row">
      <span>{P().label}</span>
      <StepperRow
        group={P().group}
        downLabel={P().fewer}
        upLabel={P().more}
        text={String(places)}
        atMin={places <= min}
        atMax={places >= max}
        onStep={step}
      />
    </div>
  );
}
