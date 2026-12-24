import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_HILL_LOOK } from "../render/hill-look";
import { OWN_HILLS, originalHillChoices, RETIRED_OWN_HILL_IDS } from "./hill-choice";
import { messages as ja } from "../text/locales/ja";
import { messages as pl } from "../text/locales/pl";
import { setTexts } from "../text/ui-text";

describe("own hills", () => {
  it("builds the training hill with the profile it always had", () => {
    expect(OWN_HILLS[0]).toEqual({
      id: "own-3",
      name: "Ćwiczebna",
      kPointM: 90,
      source: "own",
      country: "PL",
      look: DEFAULT_HILL_LOOK,
      profile: {
        startXM: 10.600000381469727,
        inrunFlatEndXM: 9.199999809265137,
        inrunLineEndXM: 25.299999237060547,
        takeoffXM: 46,
        inrunLineSlope: -1,
        inrunLineInterceptM: 230,
        inrunCurveA: 0.019999999552965164,
        inrunCurveB: -2.0119998455047607,
        inrunCurveCM: 242.8018035888672,
        inrunFrictionCoef: 0.019999999552965164,
        landingCenterXM: 115,
        landingCenterYM: 150.89999389648438,
        landingAmplitudeM: 45,
        landingInvWidthPerM: 0.019999999552965164,
        outrunStartXM: 170,
        outrunCurveA: 0.009999999776482582,
        outrunCurveB: -3.723281145095825,
        outrunCurveCM: 458.8353271484375,
        landingFrictionCoef: 0.05000000074505806,
        knollBlend: 0.30000001192092896,
      },
    });
  });

  it("gives own hills unique ids that were never retired", () => {
    const ids = OWN_HILLS.map((hill) => hill.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.filter((id) => RETIRED_OWN_HILL_IDS.has(id))).toEqual([]);
  });
});

describe("the name of a hill", () => {
  afterEach(() => {
    setTexts("pl", pl);
  });

  it("is the one of the language shown for an own hill", () => {
    const [hill] = OWN_HILLS;
    setTexts("ja", ja);
    expect(hill?.name).toBe(ja.ownHills["own-3"]);
  });

  it("is the file's own for an original hill, and follows the language without one", () => {
    const profile = OWN_HILLS[0]?.profile;
    if (!profile) throw new Error("no hill");
    const hills = originalHillChoices([
      { number: 1, name: "Suomi", kPointM: 90, profile, look: null },
      { number: 1, name: null, kPointM: 90, profile, look: null },
      { number: 40, name: null, kPointM: 90, profile, look: null },
    ]);
    expect(hills.map((hill) => hill.name)).toEqual(["Suomi", "Finlandia", "Skocznia 40"]);
    setTexts("ja", ja);
    expect(hills.map((hill) => hill.name)).toEqual(["Suomi", ja.flags.countryName.FI, ja.fallbackHill(40)]);
  });
});
