import { describe, expect, it } from "vitest";
import { hyphenateName } from "./name-hyphens";

const SHY = String.fromCodePoint(0xad);

describe("names divided in a narrow column", () => {
  it("mark the places of division in long Latin words", () => {
    expect(hyphenateName("Aatu Lehtovaara")).toBe(`Aatu Leh${SHY}to${SHY}vaa${SHY}ra`);
    expect(hyphenateName("Konstantynopolitańczykiewicz")).toBe(
      `Kon${SHY}stan${SHY}ty${SHY}no${SHY}po${SHY}li${SHY}tań${SHY}czy${SHY}kie${SHY}wicz`,
    );
    expect(hyphenateName("Wojciechowski-Szczepańczyk")).toBe(
      `Woj${SHY}cie${SHY}chow${SHY}ski-Szcze${SHY}pań${SHY}czyk`,
    );
  });

  it("leave short words, other scripts and spaces whole", () => {
    expect(hyphenateName("Aatu Lehtinen")).toBe("Aatu Lehtinen");
    expect(hyphenateName("Wielka Brytania 1")).toBe("Wielka Brytania 1");
    expect(hyphenateName("山田太郎")).toBe("山田太郎");
  });

  it("breaks a long word with no place between syllables into short pieces", () => {
    expect(hyphenateName("bcdfghjklm")).toBe(`bcd${SHY}fgh${SHY}jkl${SHY}m`);
  });
});
