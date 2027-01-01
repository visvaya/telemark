import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomLink } from "../../multiplayer/room-link";
import type { RoomPlayerView, RoomView } from "../../multiplayer/room-protocol";
import { encodeInputs } from "../../storage/input-codec";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import type { BackAction } from "../back-action";
import type { JumpHooks } from "../challenge-run";
import type { JumpView } from "../challenge-exit";
import {
  jumpNoticeLines,
  jumpRefusalLine,
  livePlateRows,
  roomJumpPlan,
  type JumpPlan,
  type LivePlateRow,
  type OwnJump,
  type RoomJumpPlan,
} from "./room-jump";
import { holdTyping } from "./hold-typing";
import { competitionNumberOf } from "./room-model";
import { LivePlate, RoomJumpExit } from "./room-jump-view";

interface Options {
  link: RoomLink;
  state: RoomConnectionState;
  view: RoomView | null;
  halfMetres: boolean;
  requestLeave: () => void;
}

/** The jump screen a room shows, its hooks, the lines it leaves behind and the back action it registers. */
export interface RoomJumpScreenState {
  plan: RoomJumpPlan;
  jumpHooks: JumpHooks | null;
  jumpView: JumpView | null;
  notices: readonly string[];
  refusalOwned: boolean;
  setJumpEscape: (action: BackAction | null) => void;
  jumpEscape: RefObject<BackAction | null>;
}

interface PlateState {
  key: string | null;
  view: RoomView | null;
  rows: readonly LivePlateRow[];
}

const sameJump = (now: OwnJump | null, seed: number, round: number): OwnJump | null =>
  now?.seed === seed && now.round === round ? now : null;

const markDone = (now: OwnJump | null, plan: JumpPlan): OwnJump | null => {
  const same = sameJump(now, plan.seed, plan.round);
  return same === null ? now : { ...same, done: true };
};

const markGate = (now: OwnJump | null, plan: JumpPlan): OwnJump | null => {
  const same = sameJump(now, plan.seed, plan.round);
  return same === null ? now : { ...same, leftGate: true };
};

/** The player's own name as the picture draws it, whose letters have no "#"; the plate never lists the player. */
const pictureName = ({ name, number }: RoomPlayerView): string => (number > 1 ? `${name} ${number}` : name);

/** The view the jump screen of the room gets: its hooks, the player's name, the menu exit and the plate. */
function jumpViewOf(
  plan: RoomJumpPlan,
  hooks: JumpHooks | null,
  ownPlayer: RoomPlayerView | null,
  plate: ReactNode,
  requestLeave: () => void,
  setOwnJump: (update: (now: OwnJump | null) => OwnJump | null) => void,
): JumpView | null {
  if (plan.screen !== "jump" || hooks === null) return null;
  return {
    hooks,
    name: ownPlayer === null ? "" : pictureName(ownPlayer),
    onDone: () => setOwnJump((now) => markDone(now, plan)),
    nowPlaying: `${ROOMS_TEXT.mode.subtitle}: ${UI_TEXT.hillLabel(plan.hill.name, plan.hill.kPointM)}`,
    exit: <RoomJumpExit onLeave={requestLeave} />,
    overlay: plate,
  };
}

/** The jump of a room as the screen sees it: the plan, the hooks, the plate rows and the menu exit. */
export function useRoomJump({ link, state, view, halfMetres, requestLeave }: Options): RoomJumpScreenState {
  const [ownJump, setOwnJump] = useState<OwnJump | null>(null);
  const [plate, setPlate] = useState<PlateState>({ key: null, view: null, rows: [] });
  const jumpEscape = useRef<BackAction | null>(null);
  const setJumpEscape = useCallback((action: BackAction | null) => {
    jumpEscape.current = action;
  }, []);
  const plan = roomJumpPlan(state, ownJump);
  if (plan.screen === "jump" && !plan.continued && view !== null && sameJump(ownJump, plan.seed, plan.round) === null) {
    setOwnJump({
      seed: plan.seed,
      round: plan.round,
      endsAtMs: view.roundEndsAtMs ?? 0,
      leftGate: false,
      done: false,
      // Read while the screen that is left still stands, with its field focused.
      typed: document.activeElement?.matches("input[type=text], textarea") === true,
    });
  }
  if (plan.screen === "room" && view?.phase === "lobby" && ownJump !== null) setOwnJump(null);

  const current = plan.screen === "jump" ? sameJump(ownJump, plan.seed, plan.round) : null;
  const typed = current?.typed === true;
  useEffect(() => (typed ? holdTyping() : undefined), [typed]);

  let rows: readonly LivePlateRow[] = [];
  if (plan.screen === "jump" && view !== null) {
    if (plate.key !== plan.key) {
      rows = livePlateRows([], view);
      setPlate({ key: plan.key, view, rows });
    } else if (plate.view !== view) {
      rows = livePlateRows(plate.rows, view);
      setPlate({ key: plan.key, view, rows });
    } else {
      rows = plate.rows;
    }
  }

  const jumpActions: JumpHooks | null =
    plan.screen === "jump"
      ? {
          seed: plan.seed,
          nowMs: () => link.serverNowMs(Date.now()),
          lastStartMs: plan.lastStartMs,
          onLapsed: () => setOwnJump((now) => markDone(now, plan)),
          onUsed: () => undefined,
          onScored: (_result, inputs) => {
            link.jump(plan.round, encodeInputs(inputs));
          },
          onLeftGate: () => {
            link.phase("flying", plan.round);
            setOwnJump((now) => markGate(now, plan));
          },
        }
      : null;
  const ownPlayer = view?.players.find((player) => player.own) ?? null;
  // The time to start is shown until the jumper leaves the gate.
  const lastStartMs = plan.screen === "jump" && current?.leftGate !== true ? plan.lastStartMs : null;
  const plateNode = (
    <LivePlate
      rows={rows}
      halfMetres={halfMetres}
      link={link}
      lastStartMs={lastStartMs}
      competition={view === null ? null : competitionNumberOf(view)}
    />
  );
  const jumpView = jumpViewOf(plan, jumpActions, ownPlayer, plateNode, requestLeave, setOwnJump);

  return {
    plan,
    jumpHooks: jumpActions,
    jumpView,
    notices: plan.screen === "room" ? jumpNoticeLines(plan.notices, state.refusal, ownJump, view) : [],
    refusalOwned: jumpRefusalLine(state.refusal, ownJump, view) !== null,
    setJumpEscape,
    jumpEscape,
  };
}
