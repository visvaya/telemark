import {
  useEffect,
  useId,
  useRef,
  useState,
  type Dispatch,
  type ReactElement,
  type SetStateAction,
  type ReactNode,
} from "react";
import type { ConnectionPhase, RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomLink } from "../../multiplayer/room-link";
import type { ChatLineMessage, RoomPlayerView, RoomView } from "../../multiplayer/room-protocol";
import { ROOM, readRoomCode } from "../../multiplayer/room-rules";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { useLatest } from "../use-latest";
import { rememberOwnKeys, settleWaitingChat, type WaitingChat } from "./chat-model";
import { EndScreen } from "./end-screen";
import { HillsScreen } from "./hills-screen";
import { PlayerScreen } from "./player-screen";
import { QuestionScreen } from "./question-screen";
import { ReportScreen } from "./report-screen";
import type { RoomJoinLink } from "./room-join";
import { roomLinkAction, settleSubview, type RoomSubview } from "./room-navigation";
import { isLeader, leaveNeedsQuestion, leavingLosesJumps, playerShownName, type LeaderTool } from "./room-model";
import { RoomScreen } from "./room-screen";
import type { DrawRoomJump } from "./room-jump";
import { areChatRulesSeen, markChatRulesSeen, rememberRoomHill } from "./rooms-memory";
import { RulesScreen } from "./rules-screen";
import { SettingsScreen } from "./settings-screen";
import { useRoomJump } from "./use-room-jump";
import { roomName } from "./room-name";

const Q = () => ROOMS_TEXT.questions;

interface UnreachableProps {
  onRetry: () => void;
  onBack: () => void;
  connecting: boolean;
  bottom: { readonly name: string; readonly value: string };
}

/** Shown when two tries in a row never reached a room: the code may be wrong or the connection is down. */
function UnreachableScreen({ onRetry, onBack, connecting, bottom }: UnreachableProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const reasonId = useId();
  useEntryFocus(headingRef, true);
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} bottom={bottom}>
      <div className="rooms-stack">
        <h2 className="screen-subtitle" tabIndex={-1} ref={headingRef} aria-describedby={reasonId}>
          {ROOMS_TEXT.room.unreachableTitle}
        </h2>
        <p id={reasonId} className="note" role="status">
          {connecting ? ROOMS_TEXT.room.connecting : ROOMS_TEXT.room.unreachable}
        </p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button main-action" onClick={onRetry}>
            {UI_TEXT.challenge.retry}
          </button>
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

interface WaitingProps {
  text: string;
  bottom: { readonly name: string; readonly value: string };
  onBack: () => void;
}

export function WaitingScreen({ text, bottom, onBack }: WaitingProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textId = useId();
  useEntryFocus(headingRef, true);
  return (
    <ScreenFrame title={UI_TEXT.menu.multiplayer} headingRef={headingRef} headingDescribedBy={textId} bottom={bottom}>
      <div className="rooms-stack">
        <p id={textId} className="note" role="status">
          {text}
        </p>
        <div className="rooms-actions">
          <button type="button" className="row pixel-button main-action" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </div>
    </ScreenFrame>
  );
}

function ownChatLines(state: RoomConnectionState): readonly ChatLineMessage[] {
  const ownId = state.view?.players.find((player) => player.own)?.id;
  if (ownId === undefined) return [];
  return state.chat.filter((entry): entry is ChatLineMessage => entry.type === "chat" && entry.id === ownId);
}

function useRoomChat(link: RoomLink, state: RoomConnectionState) {
  const [draft, setDraft] = useState("");
  const latestDraft = useLatest(draft);
  const pending = useRef<WaitingChat | null>(null);
  // Every own line seen so far: notices push old ones out, and a reconnect replays them.
  const seenKeys = useRef<ReadonlySet<string>>(new Set());
  useEffect(() => {
    const lines = ownChatLines(state);
    const result = settleWaitingChat(pending.current, state, lines, state.chatRefusal, latestDraft.current);
    seenKeys.current = rememberOwnKeys(seenKeys.current, lines);
    pending.current = result.waiting;
    if (result.draft !== latestDraft.current) setDraft(result.draft);
  }, [state, latestDraft]);
  const sendNow = (text: string) => {
    if (pending.current !== null) return;
    const earlierKeys = rememberOwnKeys(seenKeys.current, ownChatLines(state));
    if (!link.chat(text)) return;
    pending.current = { text, earlierKeys, generation: state.generation };
  };
  return { draft, setDraft, sendNow };
}

/** Sends the tool of an open player question; false when nothing was sent and the question stays. */
function sendQuestionTool(link: RoomLink, tool: "handOver" | "remove" | "ban", id: string): boolean {
  if (tool === "handOver") return link.handOver(id);
  if (tool === "remove") return link.remove(id);
  return link.ban(id);
}

function PlayerQuestion({
  view,
  target,
  tool,
  onCancel,
  onConfirm,
  reconnecting,
}: {
  view: RoomView;
  target: RoomPlayerView;
  tool: "handOver" | "remove" | "ban";
  onCancel: () => void;
  onConfirm: () => void;
  reconnecting: boolean;
}) {
  const name = playerShownName(target);
  const shown = roomName(name);
  const ask = {
    handOver: { title: Q().handOver(shown), note: Q().handOverNote, confirm: Q().yesHandOver },
    remove: { title: Q().remove(shown), note: Q().removeNote, confirm: Q().yesRemove },
    ban: { title: Q().ban(shown), note: Q().banNote, confirm: Q().yesBan },
  }[tool];
  return (
    <QuestionScreen
      title={ask.title}
      notes={[ask.note]}
      confirm={ask.confirm}
      safe={Q().no}
      code={view.code}
      onCancel={onCancel}
      onConfirm={onConfirm}
      reconnecting={reconnecting}
    />
  );
}

function LeaveQuestion({
  view,
  onCancel,
  onConfirm,
  reconnecting,
}: {
  view: RoomView;
  onCancel: () => void;
  onConfirm: () => void;
  reconnecting: boolean;
}) {
  const notes: string[] = [];
  if (isLeader(view) && view.players.some((player) => !player.own)) notes.push(Q().leaveLeader);
  if (leavingLosesJumps(view)) notes.push(Q().leaveRound);
  return (
    <QuestionScreen
      title={Q().leave}
      notes={notes}
      confirm={Q().confirmLeave}
      safe={Q().stay}
      code={view.code}
      onCancel={onCancel}
      onConfirm={onConfirm}
      reconnecting={reconnecting}
    />
  );
}

interface SubViewProps {
  link: RoomLink;
  view: RoomView;
  halfMetres: boolean;
  safe: RoomSubview;
  state: RoomConnectionState;
  hidden: ReadonlySet<string>;
  draft: string;
  rulesSeen: boolean;
  setDraft: (text: string) => void;
  sendNow: (text: string) => void;
  requestLeave: () => void;
  backToRoom: () => void;
  backToPlayer: (id: string) => void;
  doLeave: () => void;
  setSubview: (next: RoomSubview) => void;
  setHidden: (update: (now: ReadonlySet<string>) => ReadonlySet<string>) => void;
  markRulesSeen: () => void;
  notices: readonly string[];
  roomRefusalQuiet: boolean;
  updateNotice: ReactNode;
}

/** The leader's screens that set the room up: its settings and the choice of its hills. */
function LeaderSetup({ kind, link, view, state, backToRoom }: SubViewProps & { kind: "settings" | "hills" }) {
  const reconnecting = state.phase === "reconnecting";
  const nextNoticeAtMs = useRef(0);
  // An idle leader loses the lead, and a long choice sends nothing until made. The room's own choice, sent again
  // on a tick, says that the leader is here and changes nothing.
  const onTick = () => {
    const nowMs = performance.now();
    if (nowMs < nextNoticeAtMs.current) return;
    if (link.settings(view.hillIds, view.doubleCup)) nextNoticeAtMs.current = nowMs + ROOM.HILL_TICK_NOTICE_MS;
  };
  if (kind === "settings") {
    return (
      <SettingsScreen
        view={view}
        refusal={state.refusal}
        onAccess={(access) => link.access(access)}
        onNewCode={() => link.newCode()}
        onPlaces={(places) => link.places(places)}
        onComputers={(level) => link.computers(level)}
        onChatOn={(on) => link.chatOn(on)}
        onUnban={(id) => link.unban(id)}
        onBack={backToRoom}
        reconnecting={reconnecting}
      />
    );
  }
  return (
    <HillsScreen
      view={view}
      onTick={onTick}
      onChoose={(hillIds, doubleCup) => {
        // Not sent without a connection: the choice then stays on the screen.
        if (link.settings(hillIds, doubleCup)) backToRoom();
      }}
      onBack={backToRoom}
      reconnecting={reconnecting}
    />
  );
}

function SubView(p: SubViewProps) {
  const { link, view, safe, state, hidden, draft, rulesSeen, setSubview } = p;
  const reconnecting = state.phase === "reconnecting";
  if (safe.kind === "rules") {
    return <RulesScreen onAccept={p.markRulesSeen} reconnecting={reconnecting} />;
  }
  if ((safe.kind === "settings" || safe.kind === "hills") && isLeader(view)) {
    return <LeaderSetup {...p} kind={safe.kind} />;
  }
  const target =
    safe.kind === "player" || safe.kind === "report" || safe.kind === "question"
      ? view.players.find((player) => player.id === safe.id)
      : undefined;
  if (safe.kind === "report" && target !== undefined) {
    return (
      <ReportScreen
        code={view.code}
        target={target}
        chat={state.chat}
        onBack={() => p.backToPlayer(target.id)}
        reconnecting={reconnecting}
      />
    );
  }
  if (safe.kind === "player" && target !== undefined) {
    return (
      <PlayerScreen
        view={view}
        target={target}
        refusal={state.refusal}
        hidden={hidden.has(target.id)}
        onBack={p.backToRoom}
        onHide={() =>
          p.setHidden((now) => {
            const next = new Set(now);
            if (next.has(target.id)) next.delete(target.id);
            else next.add(target.id);
            return next;
          })
        }
        onReport={() => setSubview({ kind: "report", id: target.id })}
        onTool={(tool: LeaderTool) => {
          if (tool === "silence") link.silence(target.id);
          else if (tool === "unsilence") link.unsilence(target.id);
          else setSubview({ kind: "question", tool, id: target.id });
        }}
        reconnecting={reconnecting}
      />
    );
  }
  if (safe.kind === "question" && target !== undefined) {
    return (
      <PlayerQuestion
        view={view}
        target={target}
        tool={safe.tool}
        onCancel={() => p.backToPlayer(target.id)}
        onConfirm={() => {
          if (sendQuestionTool(link, safe.tool, target.id)) p.backToRoom();
        }}
        reconnecting={reconnecting}
      />
    );
  }
  if (safe.kind === "leave-question") {
    return <LeaveQuestion view={view} onCancel={p.backToRoom} onConfirm={p.doLeave} reconnecting={reconnecting} />;
  }
  return (
    <RoomScreen
      view={view}
      link={link}
      live={state.phase === "inRoom" && state.socket === "open"}
      reconnecting={reconnecting}
      chat={state.chat}
      chatRefusal={state.chatRefusal}
      refusal={state.refusal}
      refusalQuiet={p.roomRefusalQuiet}
      halfMetres={p.halfMetres}
      pendingJump={state.pendingJump}
      notices={p.notices}
      updateNotice={p.updateNotice}
      hidden={hidden}
      draft={draft}
      onDraft={p.setDraft}
      onSend={(text) => {
        if (!rulesSeen) setSubview({ kind: "rules" });
        else p.sendNow(text);
      }}
      onOpenRules={() => setSubview({ kind: "rules" })}
      onOpenPlayer={(player) => setSubview({ kind: "player", id: player.id })}
      onOpenHills={() => setSubview({ kind: "hills" })}
      onOpenSettings={() => setSubview({ kind: "settings" })}
      onLeave={p.requestLeave}
      onStart={() => {
        link.start();
      }}
      onRematch={() => {
        link.rematch();
      }}
      onReady={(ready) => {
        link.ready(ready);
      }}
    />
  );
}

interface LeaveOptions {
  link: RoomLink;
  target: string;
  phase: ConnectionPhase;
  view: RoomView | null;
  join: RoomJoinLink | null;
  onLeaveRoom: (joinCode?: string) => void;
  setSubview: Dispatch<SetStateAction<RoomSubview>>;
}

/** Leaving a room by its button or by a link opened inside it, with the question when there is one to ask. */
function useRoomLeaving({ link, target, phase, view, join, onLeaveRoom, setSubview }: LeaveOptions) {
  const leaving = useRef(false);
  const handledJoin = useRef<number | null>(join?.seq ?? null);
  const pendingJoin = useRef<RoomJoinLink | null>(null);
  const endJoin = useRef<RoomJoinLink | null>(null);
  const doLeave = () => {
    if (leaving.current) return;
    leaving.current = true;
    link.leave();
    const joinCode = pendingJoin.current?.code;
    pendingJoin.current = null;
    onLeaveRoom(joinCode);
  };
  const requestLeave = () => {
    if (leaving.current) return;
    const pending = pendingJoin.current;
    const needsQuestion = view !== null && leaveNeedsQuestion(view);
    const action =
      pending === null ? (needsQuestion ? "ask" : "leave") : roomLinkAction(phase, target, pending.code, needsQuestion);
    if (action === "stay") {
      pendingJoin.current = null;
      setSubview((now) => (now.kind === "leave-question" ? { kind: "room" } : now));
      return;
    }
    if (action === "ask") {
      setSubview({ kind: "leave-question" });
      return;
    }
    doLeave();
  };
  const backToRoom = () => {
    pendingJoin.current = null;
    setSubview({ kind: "room" });
  };
  const handleJoin = (linkToRoom: RoomJoinLink) => {
    if (leaving.current) return;
    pendingJoin.current = linkToRoom;
    requestLeave();
  };
  const latestJoin = useLatest(handleJoin);
  useEffect(() => {
    if (join === null || handledJoin.current === join.seq) return;
    handledJoin.current = join.seq;
    latestJoin.current(join);
  }, [join, latestJoin]);
  useEffect(() => {
    if (phase === "ended") {
      const pending = pendingJoin.current;
      if (pending !== null) {
        endJoin.current = pending;
        pendingJoin.current = null;
        setSubview({ kind: "room" });
      }
    } else if (phase === "inRoom") {
      endJoin.current = null;
    }
  }, [phase, setSubview]);
  return { doLeave, requestLeave, backToRoom, endJoinCode: () => endJoin.current?.code };
}

/** The screens before the room's own: the end of the room, or waiting for its first view. */
function RoomEndOrWaiting({
  state,
  link,
  knownCode,
  onEndBack,
  endJoinCode,
  updateNotice,
}: {
  state: RoomConnectionState;
  link: RoomLink;
  knownCode: string | null;
  onEndBack: (joinCode?: string) => void;
  endJoinCode: () => string | undefined;
  updateNotice: ReactNode;
}): ReactElement | null {
  const bar = (stateText: string): { name: string; value: string } => ({
    name: ROOMS_TEXT.list.roomFallback,
    value: knownCode ?? stateText,
  });
  if (state.phase === "ended") {
    return (
      <EndScreen
        reason={state.reason ?? "closed"}
        bottom={bar(ROOMS_TEXT.room.endTitle)}
        onBack={() => onEndBack(endJoinCode())}
        onRetry={() => {
          link.retryNow();
        }}
        updateNotice={updateNotice}
      />
    );
  }
  if (state.view !== null) return null;
  if (state.unreachable) {
    return (
      <UnreachableScreen
        connecting={state.socket !== "none"}
        bottom={bar(state.socket !== "none" ? ROOMS_TEXT.room.connecting : ROOMS_TEXT.room.unreachableTitle)}
        onRetry={() => {
          link.retryNow();
        }}
        onBack={() => onEndBack()}
      />
    );
  }
  return (
    <WaitingScreen
      text={state.phase === "reconnecting" ? ROOMS_TEXT.room.reconnecting : ROOMS_TEXT.room.connecting}
      bottom={bar(state.phase === "reconnecting" ? ROOMS_TEXT.room.reconnecting : ROOMS_TEXT.room.connecting)}
      onBack={() => onEndBack()}
    />
  );
}

interface Props {
  link: RoomLink;
  state: RoomConnectionState;
  halfMetres: boolean;
  join: RoomJoinLink | null;
  drawJump: DrawRoomJump;
  onLeaveRoom: (joinCode?: string) => void;
  onEndBack: (joinCode?: string) => void;
  setBackHandler: (handler: (keepOpen: boolean) => void) => void;
  updateNotice: ReactNode;
}

/** The leave question over a jump: Escape stays first, as it does for the back gesture. */
function JumpLeaveQuestion(props: {
  view: RoomView;
  onCancel: () => void;
  onConfirm: () => void;
  reconnecting: boolean;
}) {
  const { onCancel } = props;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.repeat || event.defaultPrevented) return;
      event.preventDefault();
      onCancel();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <LeaveQuestion
      view={props.view}
      onCancel={props.onCancel}
      onConfirm={props.onConfirm}
      reconnecting={props.reconnecting}
    />
  );
}

/** A connected room: the room itself, its chat, the player screen, settings, rules and the questions. */
export function RoomRoute(props: Props) {
  const { link, state, halfMetres, join, drawJump, onLeaveRoom, onEndBack, setBackHandler, updateNotice } = props;
  const view = state.view;
  const [subview, setSubview] = useState<RoomSubview>({ kind: "room" });
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const [rulesSeen, setRulesSeen] = useState(() => areChatRulesSeen());
  const previousView = useRef<RoomView | null>(null);
  const { doLeave, requestLeave, backToRoom, endJoinCode } = useRoomLeaving({
    link,
    target: view?.code ?? state.target,
    phase: state.phase,
    view,
    join,
    onLeaveRoom,
    setSubview,
  });
  const { draft, setDraft, sendNow } = useRoomChat(link, state);
  const jump = useRoomJump({ link, state, view, halfMetres, requestLeave });
  const jumpShown = jump.plan.screen === "jump";

  useEffect(() => {
    if (view === null) return;
    // Read now: React may run the update later, after the ref holds the new view.
    const previous = previousView.current;
    previousView.current = view;
    setSubview((now) => settleSubview(previous, view, now));
  }, [view]);
  useEffect(() => {
    if (view !== null) rememberRoomHill(view.hillId);
  }, [view]);
  if (jumpShown && subview.kind !== "room" && subview.kind !== "leave-question") setSubview({ kind: "room" });

  const safe = view === null ? null : settleSubview(null, view, subview);
  const leaveQuestionOverJump = jumpShown && safe?.kind === "leave-question";
  const backToPlayer = (id: string) => setSubview({ kind: "player", id });
  const handleBack = (keepOpen: boolean) => {
    if (state.phase === "ended") return onEndBack(endJoinCode());
    if (jumpShown) {
      if (leaveQuestionOverJump) {
        backToRoom();
        return;
      }
      jump.jumpEscape.current?.(keepOpen);
      return;
    }
    if (view === null) return onEndBack();
    if (safe === null || safe.kind === "room") return requestLeave();
    if (safe.kind === "leave-question") return backToRoom();
    if (safe.kind === "question" || safe.kind === "report") return backToPlayer(safe.id);
    return backToRoom();
  };
  const latestBack = useLatest(handleBack);
  useEffect(() => {
    setBackHandler((keepOpen) => latestBack.current(keepOpen));
  }, [setBackHandler, latestBack]);

  if (state.phase === "ended" || view === null) {
    const knownCode = view?.code ?? readRoomCode(state.target);
    return (
      <RoomEndOrWaiting
        state={state}
        link={link}
        knownCode={knownCode}
        onEndBack={onEndBack}
        endJoinCode={endJoinCode}
        updateNotice={updateNotice}
      />
    );
  }
  if (jump.plan.screen === "jump" && jump.jumpView !== null && jump.jumpHooks !== null) {
    return (
      <>
        <div inert={leaveQuestionOverJump}>
          {drawJump({
            key: jump.plan.key,
            hill: jump.plan.hill,
            hooks: jump.jumpHooks,
            view: jump.jumpView,
            covered: leaveQuestionOverJump,
            setEscapeAction: jump.setJumpEscape,
          })}
        </div>
        {leaveQuestionOverJump && (
          <JumpLeaveQuestion
            view={view}
            onCancel={backToRoom}
            onConfirm={doLeave}
            reconnecting={state.phase === "reconnecting"}
          />
        )}
      </>
    );
  }
  if (safe === null) return null;
  return (
    <SubView
      link={link}
      updateNotice={updateNotice}
      view={view}
      safe={safe}
      state={state}
      halfMetres={halfMetres}
      hidden={hidden}
      draft={draft}
      rulesSeen={rulesSeen}
      setDraft={setDraft}
      sendNow={sendNow}
      requestLeave={requestLeave}
      backToRoom={backToRoom}
      backToPlayer={backToPlayer}
      doLeave={doLeave}
      setSubview={setSubview}
      setHidden={setHidden}
      markRulesSeen={() => {
        markChatRulesSeen();
        setRulesSeen(true);
        backToRoom();
      }}
      notices={jump.notices}
      roomRefusalQuiet={jump.refusalOwned}
    />
  );
}
