import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { playerKeyFrom } from "../../challenge/challenge-client";
import { makeRoom } from "../../multiplayer/room-client";
import type { RoomAccess } from "../../multiplayer/room-rules";
import type { ChallengeSave } from "../../storage/challenge-save";
import { withChallenge, type SaveData } from "../../storage/save-data";
import { ROOMS_TEXT } from "../../text/ui-text";
import { makeRoomErrorText } from "./failures";
import { roomIdentity, savedChallengeName, withRoomIdentity } from "./identity";
import { JoinScreen } from "./join-screen";
import { ListScreen } from "./list-screen";
import type { RoomListRow } from "./list-model";
import { MakeScreen, type MakeFields } from "./make-screen";
import { ModeScreen } from "./mode-screen";
import { NamePromptScreen } from "./name-prompt-screen";
import { playerNameProblem } from "./names";
import { send } from "../send";
import { readRoomCode } from "../../multiplayer/room-rules";
import { lastRoomHillId } from "./rooms-memory";
import type { RoomJoinLink } from "./room-join";
import type { DrawRoomJump } from "./room-jump";
import { RoomRoute, WaitingScreen } from "./room-route";
import type { RoomLinkStart } from "./use-room-link";
import { useRoomLink } from "./use-room-link";

export interface RoomsProps {
  save: SaveData;
  halfMetres: boolean;
  update: (next: (current: SaveData) => SaveData) => void;
  /** Draws a jump screen from what a room knows, with the records, settings and sounds of the application. */
  drawJump: DrawRoomJump;
  /** A link `/#room=CODE` that opened the screens, with a number that changes for every new link. */
  join: RoomJoinLink | null;
  onExit: () => void;
  setEscapeAction: (action: ((keepOpen: boolean) => void) | null) => void;
  focusOnEntry: boolean;
  /** Whether a game of turns is kept; the choice resumes it and keeps the way to a new one. */
  turnsKept: boolean;
  /** Opens the setup of turns on one device. */
  onTurns: () => void;
  /** Goes on with the kept game of turns; says why it cannot instead. */
  onResumeTurns: () => string | null;
  /** How to get the newer release, shown where this one is refused as too old. */
  updateNotice: ReactNode;
}

type Route =
  | { readonly kind: "mode" }
  | { readonly kind: "list" }
  | { readonly kind: "make"; readonly access: RoomAccess }
  | { readonly kind: "join"; readonly code: string; readonly link?: number }
  | { readonly kind: "join-name"; readonly listId: string };

const freshKey = () => playerKeyFrom(crypto.getRandomValues(new Uint8Array(32)));

const routesFor = (join: RoomJoinLink | null): Route[] =>
  join === null ? [{ kind: "mode" }] : [{ kind: "mode" }, { kind: "join", code: join.code, link: join.seq }];

/** Links whose join screen already opened once; coming back to the screens later shows the choice. */
const openedJoins = new WeakSet<RoomJoinLink>();

const initialRoutes = (join: RoomJoinLink | null): Route[] =>
  join === null || openedJoins.has(join) ? [{ kind: "mode" }] : routesFor(join);

const afterRoom = (joinCode?: string): Route[] => [
  { kind: "mode" },
  joinCode === undefined ? { kind: "list" } : { kind: "join", code: joinCode },
];

/**
 * Follows the links that open while the screens are open: the join screen takes the new code, and a room itself
 * handles a link followed in it. A link to the room shown changes nothing.
 */
function useRoomJoinLink(
  join: RoomJoinLink | null,
  active: boolean,
  changeRoutes: (change: (now: Route[]) => Route[]) => void,
): void {
  const seenJoin = useRef<number | null>(join?.seq ?? null);
  useEffect(() => {
    if (join === null || join.seq === seenJoin.current) return;
    seenJoin.current = join.seq;
    if (active) return;
    changeRoutes(() => [{ kind: "mode" }, { kind: "join", code: join.code, link: join.seq }]);
  }, [join, active, changeRoutes]);
}

interface RouteProps {
  route: Route;
  savedName: string;
  focusOnEntry: boolean;
  onBack: () => void;
  onExit: () => void;
  turnsKept: boolean;
  onTurns: () => void;
  onResumeTurns: () => string | null;
  onPush: (route: Route) => void;
  onOpenRow: (row: RoomListRow) => void;
  onMake: (fields: MakeFields) => Promise<string | null>;
  onJoinCode: (code: string, name: string) => Promise<string | null>;
  onJoinList: (listId: string, name: string) => Promise<string | null>;
}

function RouteView(p: RouteProps) {
  if (p.route.kind === "list") {
    return (
      <ListScreen
        onOpen={p.onOpenRow}
        onMake={(access) => p.onPush({ kind: "make", access: access ?? "hidden" })}
        onJoin={() => p.onPush({ kind: "join", code: "" })}
        onBack={p.onBack}
        focusOnEntry={p.focusOnEntry}
      />
    );
  }
  if (p.route.kind === "make") {
    return (
      <MakeScreen
        savedName={p.savedName}
        initialAccess={p.route.access}
        onMake={p.onMake}
        onBack={p.onBack}
        focusOnEntry={p.focusOnEntry}
      />
    );
  }
  if (p.route.kind === "join") {
    return (
      <JoinScreen
        initialCode={p.route.code}
        linkSeq={p.route.link}
        savedName={p.savedName}
        onJoin={p.onJoinCode}
        onBack={p.onBack}
        focusOnEntry={p.focusOnEntry}
      />
    );
  }
  if (p.route.kind === "join-name") {
    return (
      <NamePromptScreen
        savedName={p.savedName}
        onJoin={(name) => p.onJoinList(p.route.kind === "join-name" ? p.route.listId : "", name)}
        onBack={p.onBack}
        focusOnEntry={p.focusOnEntry}
      />
    );
  }
  return (
    <ModeScreen
      turnsKept={p.turnsKept}
      onTurns={p.onTurns}
      onResumeTurns={p.onResumeTurns}
      onList={() => p.onPush({ kind: "list" })}
      onMake={() => p.onPush({ kind: "make", access: "hidden" })}
      onJoin={() => p.onPush({ kind: "join", code: "" })}
      onBack={p.onExit}
      focusOnEntry={p.focusOnEntry}
    />
  );
}

/** Keeps the player's name and key of a room in the challenge save, or says why the name cannot be kept. */
function rememberRoom(
  save: SaveData,
  update: (next: (current: SaveData) => SaveData) => void,
  name: string,
): { readonly key: string; readonly name: string } | string {
  const identity = roomIdentity(save.challenge, name, freshKey);
  if (!identity.ok) {
    return identity.problem === "missing" ? ROOMS_TEXT.make.nameMissing : ROOMS_TEXT.make.badName;
  }
  update((prev) =>
    withChallenge(prev, (current: ChallengeSave | null) => withRoomIdentity(current, identity.name, identity.key)),
  );
  return { key: identity.key, name: identity.name };
}

/** Waiting for a room to open, with the bar naming its code when the target is one. */
function RoomWaiting({ target, onBack }: { target: string; onBack: () => void }) {
  return (
    <WaitingScreen
      text={ROOMS_TEXT.room.connecting}
      bottom={{
        name: ROOMS_TEXT.list.roomFallback,
        value: readRoomCode(target) ?? ROOMS_TEXT.room.connecting,
      }}
      onBack={onBack}
    />
  );
}

/** Opens what a room of the list asks for: the join screen by code, the name prompt, or the room itself. */
function openListRow(
  row: RoomListRow,
  savedName: string,
  changeRoutes: (change: (now: Route[]) => Route[]) => void,
  startJoin: (target: string, name: string) => string | null,
): void {
  if (row.action === "code") changeRoutes((now) => [...now, { kind: "join", code: "" }]);
  else if (row.action === "join") {
    if (playerNameProblem(savedName) !== null) changeRoutes((now) => [...now, { kind: "join-name", listId: row.id }]);
    else startJoin(row.id, savedName);
  }
}

/**
 * Gives the back gesture to the screens shown: a room registers its own handler, the screens before it go one up.
 */
function useBackHandler(setEscapeAction: RoomsProps["setEscapeAction"], inRoom: boolean, back: () => void) {
  const backRef = useRef<(keepOpen: boolean) => void>(() => undefined);
  useEffect(() => {
    setEscapeAction((keepOpen) => {
      backRef.current(keepOpen);
    });
    return () => {
      setEscapeAction(null);
    };
  }, [setEscapeAction]);
  useEffect(() => {
    if (!inRoom) backRef.current = () => back();
  }, [inRoom, back]);
  return useCallback((handler: (keepOpen: boolean) => void) => {
    backRef.current = handler;
  }, []);
}

/** The screens of multiplayer rooms: the choice, the list, making and joining, and the room itself. */
export function RoomsApp({
  save,
  halfMetres,
  update,
  join,
  drawJump,
  onExit,
  setEscapeAction,
  focusOnEntry,
  turnsKept,
  onTurns,
  onResumeTurns,
  updateNotice,
}: RoomsProps) {
  const [routes, setRoutes] = useState<Route[]>(() => initialRoutes(join));
  const [active, setActive] = useState<RoomLinkStart | null>(null);
  const [entryFocus, setEntryFocus] = useState(focusOnEntry);
  const { link, state } = useRoomLink(active);
  const route = routes.at(-1) ?? ({ kind: "mode" } as const);
  const routeToken = useRef(0);
  const changeRoutes = useCallback((change: (now: Route[]) => Route[]) => {
    routeToken.current += 1;
    setEntryFocus(true);
    setRoutes(change);
  }, []);
  useRoomJoinLink(join, active !== null, changeRoutes);
  useEffect(() => {
    if (join !== null) openedJoins.add(join);
  }, [join]);
  const back = useCallback(() => {
    if (routes.length > 1) changeRoutes((now) => now.slice(0, -1));
    else onExit();
  }, [routes.length, onExit, changeRoutes]);
  const setBackHandler = useBackHandler(setEscapeAction, active !== null, back);

  const remember = (name: string): { readonly key: string; readonly name: string } | string =>
    rememberRoom(save, update, name);
  const startJoin = (target: string, name: string): string | null => {
    const identity = remember(name);
    if (typeof identity === "string") return identity;
    setEntryFocus(true);
    setActive({ target, key: identity.key, name: identity.name });
    return null;
  };
  const make = async (fields: MakeFields): Promise<string | null> => {
    const identity = remember(fields.name);
    if (typeof identity === "string") return identity;
    const startedAt = routeToken.current;
    const answer = await makeRoom(send, {
      key: identity.key,
      hillId: lastRoomHillId(),
      access: fields.access,
      name: fields.roomName,
      places: fields.places,
    });
    if (routeToken.current !== startedAt) return null;
    if (!answer.ok) return makeRoomErrorText(answer.error);
    changeRoutes(() => [{ kind: "mode" }, { kind: "list" }]);
    setActive({ target: answer.value.code, key: identity.key, name: identity.name });
    return null;
  };
  const leaveRoom = (joinCode?: string) => {
    setActive(null);
    changeRoutes(() => afterRoom(joinCode));
  };
  const endBack = (joinCode?: string) => {
    if (joinCode !== undefined) {
      leaveRoom(joinCode);
      return;
    }
    setActive(null);
    if (routes.length <= 1) onExit();
  };
  const savedName = savedChallengeName(save.challenge);

  if (active !== null) {
    if (link === null || state === null) return <RoomWaiting target={active.target} onBack={() => endBack()} />;
    return (
      <RoomRoute
        key={active.target}
        link={link}
        state={state}
        halfMetres={halfMetres}
        join={join}
        drawJump={drawJump}
        updateNotice={updateNotice}
        onLeaveRoom={leaveRoom}
        onEndBack={endBack}
        setBackHandler={setBackHandler}
      />
    );
  }
  return (
    <RouteView
      route={route}
      savedName={savedName}
      focusOnEntry={entryFocus}
      onBack={back}
      onExit={onExit}
      turnsKept={turnsKept}
      onTurns={onTurns}
      onResumeTurns={onResumeTurns}
      onPush={(next) => changeRoutes((now) => [...now, next])}
      onOpenRow={(row) => openListRow(row, savedName, changeRoutes, startJoin)}
      onMake={make}
      onJoinCode={(code, name) => Promise.resolve(startJoin(code, name))}
      onJoinList={(listId, name) => Promise.resolve(startJoin(listId, name))}
    />
  );
}
