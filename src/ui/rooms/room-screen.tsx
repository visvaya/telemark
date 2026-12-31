import { useEffect, useLayoutEffect, useRef, useState, type RefObject, type ReactNode } from "react";
import type { ChatRefusal, PendingJump, RoomConnectionState } from "../../multiplayer/room-connection";
import type { RoomLink } from "../../multiplayer/room-link";
import type { RoomPlayerView, RoomView } from "../../multiplayer/room-protocol";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ChoiceSelect } from "../choice-select";
import { PlayerArrow } from "../contest-parts";
import { ScreenFrame } from "../screen-frame";
import { Check } from "../setup-controls";
import { EntryRow, FoldSection, type FoldView } from "../setup-parts";
import { useEntryFocus } from "../use-entry-focus";
import { useMediaQuery } from "../use-media-query";
import { useNote } from "../use-note";
import type { ChatEntry } from "./chat-model";
import { ChatPanel, ChatSpeech } from "./chat-panel";
import { NameWords } from "./name-words";
import { ScreenRefusal } from "./refusal-note";
import { ReconnectingNote } from "./phase-note";
import { SaidOnChange } from "./said-on-change";
import { useAfterPaint } from "./use-after-paint";
import { useServerNow } from "./use-server-now";
import { countdownFor, waitingBar } from "./room-countdown";
import {
  accessName,
  hillLabelOf,
  isLeader,
  ownHillChoices,
  ownPlayerOf,
  playerShownName,
  playerStateText,
  readyCount,
  roomShareUrl,
} from "./room-model";
import { formatExactDistance } from "../number-text";
import { longestJumpOf, roomResults, type RoomResults } from "./room-results";
import { BetweenStage, FinishedStage, StageActions, WaitStage } from "./room-stages";
import { isRoomFold, setRoomFold, type RoomFold } from "./rooms-memory";
import { roomName } from "./room-name";

const R = () => ROOMS_TEXT;

/** The two-column room needs width and height: a phone on its side keeps the start button in the bottom bar. */
const WIDE_QUERY = "(min-width: 1100px) and (min-height: 600px)";

/**
 * What the bar of a stage screen says: who is still jumping or when the next round comes, or the longest jump.
 * @internal Exported for tests; the stage screen uses it in this module.
 */
export function stageBottom(
  view: RoomView,
  results: RoomResults,
  countdown: string | null,
  halfMetres: boolean,
): {
  name: string;
  value: string;
} {
  if (view.phase === "round") {
    const name = results.jumping.length === 0 ? ROOMS_TEXT.wait.barEnd : ROOMS_TEXT.wait.barName;
    return { name, value: waitingBar(results.jumping.length, countdown) };
  }
  if (view.phase === "between") {
    return { name: ROOMS_TEXT.between.next, value: countdown ?? "" };
  }
  const longest = longestJumpOf(view);
  const value =
    longest === null
      ? ROOMS_TEXT.result.noJumps
      : `${UI_TEXT.competition.distance(formatExactDistance(longest.distanceM, halfMetres))}${UI_TEXT.punctuation.list}${roomName(longest.name)}`;
  return { name: ROOMS_TEXT.result.longest, value };
}

/** The words a screen reader hears once when the table changes phase, never once per second. */
function phaseAnnouncement(view: RoomView): string {
  if (view.phase === "round") return ROOMS_TEXT.wait.table;
  if (view.phase === "between") return UI_TEXT.competition.afterRound(view.round);
  if (view.phase === "finished") return ROOMS_TEXT.result.note;
  return ROOMS_TEXT.room.lobbyBack;
}

/**
 * When an update of a stage screen removes the focused control, the focus goes to the same player's button
 * if there is one now, else to the heading. A control outside the removed one, or a focus already on the page
 * body, is left where it is.
 */
function useStageFocusRescue(headingRef: RefObject<HTMLHeadingElement | null>, active: boolean): void {
  const last = useRef<Element | null>(null);
  const wasActive = useRef(false);
  useEffect(() => {
    const focusIn = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (target.closest(".screen-frame") === null) return;
      last.current = target;
    };
    const focusOut = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || target !== last.current) return;
      // The control is still there after the update, so the player moved the focus away, to the page body.
      // A window switch takes the focus on the page body too but leaves `activeElement` on the control.
      if (event.relatedTarget === null) {
        queueMicrotask(() => {
          if (last.current === target && target.isConnected && document.activeElement !== target) last.current = null;
        });
      }
    };
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    return () => {
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
    };
  }, []);
  useLayoutEffect(() => {
    const leavingStage = wasActive.current && !active;
    wasActive.current = active;
    if (!active && !leavingStage) return;
    const lost = last.current;
    if (lost === null) return;
    const gone = !lost.isConnected || lost.getClientRects().length === 0 || lost.closest("[inert]") !== null;
    if (!gone) return;
    const now = document.activeElement;
    if (now !== null && now !== document.body && now !== lost && now.isConnected) return;
    last.current = null;
    const playerId = lost instanceof HTMLElement ? (lost.dataset["roomPlayer"] ?? null) : null;
    const same =
      playerId === null
        ? null
        : Array.from(document.querySelectorAll(`[data-room-player="${CSS.escape(playerId)}"]`)).find(
            (one) => one.getClientRects().length > 0,
          );
    if (same instanceof HTMLElement) same.focus({ preventScroll: true });
    else headingRef.current?.focus({ preventScroll: true });
  });
}

function RoomPrimary({ view }: { view: RoomView }) {
  const [note, setNote] = useNote<{ text: string; error: boolean } | null>(null);
  const share = async () => {
    const address = `${globalThis.location.origin}${globalThis.location.pathname}`;
    const url = roomShareUrl(address, view.code);
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setNote({ text: R().room.copied, error: false });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNote({
        text: typeof navigator.share === "function" ? R().room.shareFailed : R().room.copyFailed,
        error: true,
      });
    }
  };
  return (
    <>
      <div className="rooms-code-head">
        <span className="note">{R().room.codeLabel}</span>
        <span className="note rooms-code-access">{accessName(view.access)}</span>
      </div>
      <p className="rooms-code">{view.code}</p>
      <button type="button" className="row pixel-button rooms-share" onClick={() => void share()}>
        {R().room.sendLink}
      </button>
      <div role="status" aria-live="polite">
        {note !== null && <p className={note.error ? "note error" : "note"}>{note.text}</p>}
      </div>
    </>
  );
}

function RoomPlayers({
  view,
  folds,
  onOpenPlayer,
}: {
  view: RoomView;
  folds: FoldView<RoomFold>;
  onOpenPlayer: (player: RoomPlayerView) => void;
}) {
  return (
    <FoldSection<RoomFold>
      id="players"
      title={R().players}
      count={R().list.playersCount(view.players.length, view.places)}
      view={folds}
    >
      <ul className="rooms-players">
        {view.players.map((player) => {
          const name = playerShownName(player);
          const named = player.host ? R().room.host(name) : name;
          return (
            <EntryRow
              key={player.id}
              id={`rooms-player-${player.id}`}
              name={named}
              drawnName={<NameWords text={named} />}
              rowClassName={player.own ? "rooms-player-own" : undefined}
              leading={player.own ? <PlayerArrow /> : undefined}
              value={playerStateText(player, view.phase)}
              onOpen={player.own ? undefined : () => onOpenPlayer(player)}
            />
          );
        })}
      </ul>
    </FoldSection>
  );
}

function RoomMore({
  view,
  link,
  live,
  leader,
  wide,
  ownReady,
  onOpenSettings,
  onLeave,
  onStart,
}: {
  view: RoomView;
  link: RoomLink;
  live: boolean;
  leader: boolean;
  wide: boolean;
  ownReady: boolean;
  onOpenSettings: () => void;
  onLeave: () => void;
  onStart: () => void;
}) {
  const choices = ownHillChoices();
  const ids = choices.map((hill) => hill.id);
  const names: Record<string, string> = {};
  for (const hill of choices) names[hill.id] = hill.label;
  return (
    <div className="rooms-more">
      {!leader && (
        <Check
          label={R().room.readyCheck}
          checked={ownReady}
          onChange={(on) => {
            if (live) link.ready(on);
          }}
        />
      )}
      {leader ? (
        <label className="row row-select">
          <span className="row-select-label">{R().room.hill}</span>
          <span className="row-value">{hillLabelOf(view.hillId)}</span>
          <ChoiceSelect
            className="pixel-select row-select-native"
            label={R().room.hill}
            choices={ids}
            names={names}
            value={view.hillId}
            onChange={(hillId) => link.settings(hillId)}
          />
        </label>
      ) : (
        <div className="row rooms-readonly-row">
          <span className="row-select-label">{R().room.hill}</span>
          <span className="row-value">{hillLabelOf(view.hillId)}</span>
        </div>
      )}
      {leader && (
        <button type="button" className="row pixel-button" onClick={onOpenSettings}>
          {R().room.settings}
        </button>
      )}
      <div className="rooms-room-actions">
        {leader && wide && (
          <button type="button" className="row pixel-button main-action" aria-disabled={!live} onClick={onStart}>
            {R().room.start}
          </button>
        )}
        <button type="button" className="row pixel-button" onClick={onLeave}>
          {R().room.leave}
        </button>
      </div>
    </div>
  );
}

interface StageProps {
  view: RoomView;
  results: RoomResults;
  leader: boolean;
  live: boolean;
  refusal: RoomConnectionState["refusal"];
  refusalQuiet: boolean;
  notices: readonly string[];
  updateNotice: ReactNode;
  ownReady: boolean;
  ready: { readonly ready: number; readonly total: number };
  onReady: (ready: boolean) => void;
  onOpenPlayer: (id: string) => void;
  onOpenSettings: () => void;
  onLeave: () => void;
  onStart: () => void;
  onRematch: () => void;
}

/** The lines about the last jump. */
function JumpNotices({ notices, updateNotice }: { notices: readonly string[]; updateNotice: ReactNode }) {
  return (
    <>
      {notices.map((text, index) => (
        <p key={text} id={`rooms-notice-${index}`} className="note">
          {text}
        </p>
      ))}
      <SaidOnChange text={notices.join(UI_TEXT.punctuation.sentenceGap)} />
      {notices.includes(ROOMS_TEXT.jump.reload) && updateNotice}
    </>
  );
}

/** The screen after the own jump, between the rounds or at the end, above its chat. */
function StageContent(props: StageProps) {
  const { view, results, leader } = props;
  return (
    <>
      <h2 className="screen-subtitle">{hillLabelOf(view.hillId)}</h2>
      <ScreenRefusal refusal={props.refusal} quiet={props.refusalQuiet} />
      <JumpNotices notices={props.notices} updateNotice={props.updateNotice} />
      {view.phase === "round" && <WaitStage view={view} results={results} onOpenPlayer={props.onOpenPlayer} />}
      {view.phase === "between" && <BetweenStage view={view} results={results} onOpenPlayer={props.onOpenPlayer} />}
      {view.phase === "finished" && <FinishedStage view={view} results={results} onOpenPlayer={props.onOpenPlayer} />}
      {!leader && view.phase === "between" && <p className="note">{ROOMS_TEXT.between.byItself}</p>}
      {!leader && view.phase === "finished" && <p className="note">{ROOMS_TEXT.result.rematchByLeader}</p>}
      <StageActions
        leader={leader}
        live={props.live}
        phase={view.phase}
        onOpenSettings={props.onOpenSettings}
        onLeave={props.onLeave}
        onStart={props.onStart}
        onRematch={props.onRematch}
        onReady={props.onReady}
        ownReady={props.ownReady}
        ready={props.ready}
      />
    </>
  );
}

interface Props {
  view: RoomView;
  link: RoomLink;
  live: boolean;
  reconnecting: boolean;
  chat: readonly ChatEntry[];
  chatRefusal: ChatRefusal | null;
  refusal: RoomConnectionState["refusal"];
  refusalQuiet: boolean;
  halfMetres: boolean;
  pendingJump: PendingJump | null;
  /** Lines about the last jump, such as the time being over or the jump not counting. */
  notices: readonly string[];
  /** Offered under the line that this release does not know the hill of the round. */
  updateNotice: ReactNode;
  hidden: ReadonlySet<string>;
  draft: string;
  onDraft: (text: string) => void;
  onSend: (text: string) => void;
  onOpenRules: () => void;
  onOpenPlayer: (player: RoomPlayerView) => void;
  onOpenSettings: () => void;
  onLeave: () => void;
  onStart: () => void;
  onRematch: () => void;
  onReady: (ready: boolean) => void;
}

interface BodyProps {
  props: Props;
  view: RoomView;
  stage: boolean;
  results: RoomResults | null;
  leader: boolean;
  live: boolean;
  wide: boolean;
  ownReady: boolean;
  ready: { readonly ready: number; readonly total: number };
  folds: FoldView<RoomFold>;
  openPlayer: (id: string) => void;
}

/** The content of the room screen: its main column, its chat and, in the lobby, its players and settings. */
function RoomBody({ props, view, stage, results, leader, live, wide, ownReady, ready, folds, openPlayer }: BodyProps) {
  const { link, hidden, draft, onDraft, onSend, onOpenRules } = props;
  return (
    <div className={stage ? "rooms-layout rooms-layout-stage" : "rooms-layout"}>
      <div className="rooms-primary">
        {stage && results !== null ? (
          <StageContent
            view={view}
            results={results}
            leader={leader}
            live={live}
            refusal={props.refusal}
            refusalQuiet={props.refusalQuiet}
            notices={props.notices}
            updateNotice={props.updateNotice}
            ownReady={ownReady}
            ready={ready}
            onReady={props.onReady}
            onOpenPlayer={openPlayer}
            onOpenSettings={props.onOpenSettings}
            onLeave={props.onLeave}
            onStart={props.onStart}
            onRematch={props.onRematch}
          />
        ) : (
          <>
            <ScreenRefusal refusal={props.refusal} quiet={props.refusalQuiet} />
            <JumpNotices notices={props.notices} updateNotice={props.updateNotice} />
            <RoomPrimary view={view} />
          </>
        )}
      </div>
      <div className="rooms-side">
        <div className="rooms-players-host">
          {!stage && <RoomPlayers view={view} folds={folds} onOpenPlayer={props.onOpenPlayer} />}
        </div>
        <ChatSpeech view={view} chat={props.chat} hidden={hidden} />
        <FoldSection<RoomFold> id="chat" title={R().room.chat} view={folds}>
          <ChatPanel
            view={view}
            chat={props.chat}
            hidden={hidden}
            refusal={props.chatRefusal}
            draft={draft}
            onDraft={onDraft}
            onSend={onSend}
            onOpenRules={onOpenRules}
          />
        </FoldSection>
      </div>
      {!stage && (
        <RoomMore
          view={view}
          link={link}
          live={live}
          leader={leader}
          wide={wide}
          ownReady={ownReady}
          onOpenSettings={props.onOpenSettings}
          onLeave={props.onLeave}
          onStart={props.onStart}
        />
      )}
    </div>
  );
}

/** The room: the lobby with its code, or the table after a jump, between the rounds and at the end. */
export function RoomScreen(props: Props) {
  const { view, link, live, reconnecting } = props;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const wide = useMediaQuery(WIDE_QUERY);
  const [folds, setFolds] = useState<Record<string, boolean>>(() => ({
    players: isRoomFold("players"),
    chat: isRoomFold("chat"),
  }));
  useEntryFocus(headingRef, true);
  useStageFocusRescue(headingRef, view.phase !== "lobby");
  const painted = useAfterPaint();

  const leader = isLeader(view);
  const own = ownPlayerOf(view);
  const ready = readyCount(view);
  const stage = view.phase !== "lobby";
  const results = stage ? roomResults(view, props.halfMetres, props.pendingJump) : null;
  const counting = view.phase === "round" || view.phase === "between";
  const nowMs = useServerNow(link, counting);
  const countdown = stage ? countdownFor(view, nowMs) : null;
  const viewFolds: FoldView<RoomFold> = {
    folded: folds,
    onFold: (section) => {
      setFolds((now) => {
        const next = { ...now, [section]: now[section] !== true };
        setRoomFold(section, next[section] === true);
        return next;
      });
    },
  };
  const startButton = (
    <button type="button" className="row pixel-button main-action" aria-disabled={!live} onClick={props.onStart}>
      <span>{R().room.start}</span>
      <span className="row-value">{R().room.readyCount(ready.ready, ready.total)}</span>
    </button>
  );
  const bottom = !stage
    ? leader && !wide
      ? { action: startButton }
      : { name: R().room.readyName, value: R().list.playersCount(ready.ready, ready.total) }
    : stageBottom(view, results ?? { rows: [], jumping: [], late: [] }, countdown, props.halfMetres);
  const openPlayer = (id: string) => {
    const player = view.players.find((one) => one.id === id);
    if (player !== undefined) props.onOpenPlayer(player);
  };
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      // After a jump the focus lands here: why there was none, or the own jump, is read with it.
      headingDescribedBy={`rooms-notice-0 rooms-notice-1 ${view.phase === "round" ? "rooms-own-jump" : "rooms-own-row"}`}
      notice={<ReconnectingNote reconnecting={reconnecting} />}
      bottom={bottom}
    >
      <p className="sr-only rooms-phase-live" role="status" aria-live="polite">
        {painted && <span key={`${view.phase}:${view.round}`}>{phaseAnnouncement(view)}</span>}
      </p>
      <SaidOnChange key={view.phase} text={R().room.readyCount(ready.ready, ready.total)} />
      <RoomBody
        props={props}
        view={view}
        stage={stage}
        results={results}
        leader={leader}
        live={live}
        wide={wide}
        ownReady={own?.ready === true}
        ready={ready}
        folds={viewFolds}
        openPlayer={openPlayer}
      />
    </ScreenFrame>
  );
}
