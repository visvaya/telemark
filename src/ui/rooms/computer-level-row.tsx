import { CPU_LEVEL_SETTINGS, type CpuLevelSetting } from "../../game/competition";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ChoiceList } from "../settings-controls";

/** Whether computer jumpers take the free places, and at which level: a list with "none" before the levels. */
export function ComputerLevelRow({
  level,
  onChange,
}: {
  level: CpuLevelSetting | null;
  onChange: (level: CpuLevelSetting | null) => void;
}) {
  const choices = ["off", ...CPU_LEVEL_SETTINGS.map(String)];
  const levels = CPU_LEVEL_SETTINGS.map((one) => [String(one), UI_TEXT.competition.levels[one]] as const);
  return (
    <ChoiceList
      label={ROOMS_TEXT.computers.label}
      choices={choices}
      names={Object.fromEntries([["off", ROOMS_TEXT.computers.off], ...levels])}
      value={level === null ? "off" : String(level)}
      onChange={(choice) => onChange(CPU_LEVEL_SETTINGS.find((one) => String(one) === choice) ?? null)}
    />
  );
}
