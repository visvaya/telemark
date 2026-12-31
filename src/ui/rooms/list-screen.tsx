import { useCallback, useEffect, useRef, useState } from "react";
import { fetchRooms } from "../../multiplayer/room-client";
import type { ListedRoomView } from "../../multiplayer/room-list";
import { ROOMS_TEXT, UI_TEXT } from "../../text/ui-text";
import { ScreenFrame } from "../screen-frame";
import { useEntryFocus } from "../use-entry-focus";
import { roomListRows, type RoomListRow } from "./list-model";
import { send } from "../send";
import { NameWords } from "./name-words";
import { SaidOnChange } from "./said-on-change";

const T = () => ROOMS_TEXT;

type ListState =
  | { readonly kind: "loading" }
  | { readonly kind: "error" }
  | { readonly kind: "ready"; readonly rooms: readonly ListedRoomView[] };

function RowFields({ row }: { row: RoomListRow }) {
  return (
    <>
      <span className="rooms-list-name">
        <NameWords text={row.name} />
      </span>
      <span className="sr-only">{UI_TEXT.punctuation.list}</span>
      <span className="rooms-list-meta">
        <span className="sr-only">{`${T().list.columns.leader} `}</span>
        <span className="rooms-list-leader">
          <NameWords text={row.leader} />
        </span>
        <span className="rooms-list-comma">{UI_TEXT.punctuation.list}</span>
        <span className="rooms-list-hill">{row.hill}</span>
      </span>
      <span className="rooms-list-end">
        <span className="rooms-list-players">{row.players}</span>
        <span className="rooms-list-state">{row.state}</span>
      </span>
    </>
  );
}

function ListRows({ rows, onOpen }: { rows: readonly RoomListRow[]; onOpen: (row: RoomListRow) => void }) {
  return (
    <>
      <div className="rooms-list-head" aria-hidden="true">
        <span>{T().list.columns.room}</span>
        <span>{T().list.columns.leader}</span>
        <span>{T().list.columns.hill}</span>
        <span>{T().list.columns.players}</span>
        <span>{T().list.columns.state}</span>
      </div>
      <ul className="rooms-list">
        {rows.map((row, index) => (
          <li key={row.id}>
            <button
              type="button"
              className={
                index === 0 && !row.full
                  ? "row pixel-button rooms-list-row main-action"
                  : "row pixel-button rooms-list-row"
              }
              aria-disabled={row.full}
              onClick={() => {
                if (!row.full) onOpen(row);
              }}
            >
              <RowFields row={row} />
            </button>
          </li>
        ))}
      </ul>
    </>
  );
}

interface ActionsProps {
  onRefresh: () => void;
  onMake: (access: "open" | "hidden" | undefined) => void;
  onJoin: () => void;
  onBack: () => void;
}

function EmptyList({ onRefresh, onMake, onJoin, onBack }: ActionsProps) {
  const hiddenLabel = `${T().list.emptyHidden} ${T().list.emptyHiddenNote}`;
  return (
    <>
      <p className="note">{T().list.empty}</p>
      <div className="rooms-actions rooms-list-actions">
        <button type="button" className="row pixel-button main-action" onClick={() => onMake("open")}>
          {T().list.emptyOpen}
        </button>
        <button type="button" className="row pixel-button" aria-label={hiddenLabel} onClick={() => onMake("hidden")}>
          <span className="row-text">
            <span>{T().list.emptyHidden}</span> <span className="row-second">{T().list.emptyHiddenNote}</span>
          </span>
        </button>
        <button type="button" className="row pixel-button" onClick={onJoin}>
          {T().mode.join}
        </button>
        <button type="button" className="row pixel-button" onClick={onRefresh}>
          {T().list.refresh}
        </button>
        <button type="button" className="row pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </>
  );
}

function ListMenu({ onRefresh, onMake, onJoin, onBack }: ActionsProps) {
  return (
    <div className="rooms-actions rooms-list-actions">
      <button type="button" className="row pixel-button" onClick={onRefresh}>
        {T().list.refresh}
      </button>
      <button type="button" className="row pixel-button" onClick={() => onMake(undefined)}>
        {T().mode.make}
      </button>
      <button type="button" className="row pixel-button" onClick={onJoin}>
        {T().mode.join}
      </button>
      <button type="button" className="row pixel-button" onClick={onBack}>
        {UI_TEXT.back}
      </button>
    </div>
  );
}

interface Props {
  onOpen: (row: RoomListRow) => void;
  onMake: (access: "open" | "hidden" | undefined) => void;
  onJoin: () => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** The rooms on the list and the ways to make or join one; a refresh is asked for, never polled. */
export function ListScreen({ onOpen, onMake, onJoin, onBack, focusOnEntry }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [state, setState] = useState<ListState>({ kind: "loading" });
  const request = useRef(0);
  const load = useCallback(() => {
    const token = ++request.current;
    void fetchRooms(send).then((answer) => {
      if (request.current !== token) return;
      setState(answer.ok ? { kind: "ready", rooms: answer.value } : { kind: "error" });
    });
  }, []);
  useEffect(() => {
    load();
    return () => {
      request.current += 1;
    };
  }, [load]);
  const refresh = () => {
    headingRef.current?.focus({ preventScroll: true });
    setState({ kind: "loading" });
    load();
  };
  const rows = state.kind === "ready" ? roomListRows(state.rooms) : [];
  const actions = { onRefresh: refresh, onMake, onJoin, onBack };
  const count = state.kind === "ready" ? String(rows.length) : "";
  const said = {
    loading: T().list.loading,
    error: T().list.error,
    ready: rows.length === 0 ? T().list.empty : `${T().list.barName} ${count}`,
  }[state.kind];
  return (
    <ScreenFrame
      title={UI_TEXT.menu.multiplayer}
      headingRef={headingRef}
      bottom={{ name: T().list.barName, value: count }}
    >
      <div className="rooms-stack">
        <h2 className="screen-subtitle">{T().mode.list}</h2>
        <SaidOnChange text={said} />
        {state.kind === "loading" && <p className="note">{T().list.loading}</p>}
        {state.kind === "error" && (
          <>
            <p className="note error">{T().list.error}</p>
            <div className="rooms-actions rooms-list-actions">
              <button type="button" className="row pixel-button main-action" onClick={refresh}>
                {T().list.refresh}
              </button>
              <button type="button" className="row pixel-button" onClick={onBack}>
                {UI_TEXT.back}
              </button>
            </div>
          </>
        )}
        {state.kind === "ready" && rows.length === 0 && <EmptyList {...actions} />}
        {state.kind === "ready" && rows.length > 0 && (
          <>
            <ListRows rows={rows} onOpen={onOpen} />
            <ListMenu {...actions} />
          </>
        )}
      </div>
    </ScreenFrame>
  );
}
