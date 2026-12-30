import { useEffect, useRef, useState, type ReactNode } from "react";
import type { HillChoice } from "../game/hill-choice";
import type { GameFiles } from "../storage/game-files-store";
import type { HillRecord } from "../storage/save-data";
import { UI_TEXT } from "../text/ui-text";
import { FlagIcon } from "./flag-icon";
import { FilesStatus, GameFilesLabel, useGameFilesPicker, type GameFilesNotice } from "./game-files-picker";
import { hyphenateName } from "./name-hyphens";
import { formatDistance } from "./number-text";
import { ScreenFrame } from "./screen-frame";
import {
  clampPage,
  hillsByGroup,
  pageCount,
  pageHills,
  shownHill,
  type HillGroup,
  type TrainingPages,
} from "./training-hills";
import { useEntryFocus } from "./use-entry-focus";
import { TOUCH_QUERY, useMediaQuery } from "./use-media-query";
import { useNote } from "./use-note";

/** A record whose jump can be played again, and what watching it does. */
export interface RecordReplays {
  readonly hillIds: ReadonlySet<string>;
  /** Watches the record's replay; gives back why it cannot be watched, or null. */
  onWatch: (hill: HillChoice) => string | null;
}

/** The game files the player's DSJ2 hills come from, as the picker and its status need them. */
export interface TrainingFiles {
  readonly gameFiles: GameFiles;
  readonly originalCount: number;
  readonly filesRemembered: boolean;
  onChooseFiles: (files: GameFiles) => Promise<GameFilesNotice | null>;
  onForgetFiles: () => Promise<boolean>;
}

/** The name of a record's holder; null when the record names nobody. */
function holderOf(record: HillRecord | undefined): string | null {
  const holder = record?.holder;
  if (holder === undefined || holder === "") return null;
  return typeof holder === "number" ? UI_TEXT.competition.playerName(holder) : holder;
}

/** The second line of a hill's row: the record's distance and its holder, "96,50 m, Gracz 1". */
function recordLine(record: HillRecord): string {
  const holder = holderOf(record);
  return [UI_TEXT.competition.distance(formatDistance(record.distanceM, false)), holder]
    .filter((part): part is string => part !== null)
    .join(UI_TEXT.punctuation.list);
}

/** The record at the bottom of the training screen: the selected hill's name and its record. */
function recordSummary(hill: HillChoice | undefined, records: Readonly<Record<string, HillRecord>>): string {
  if (hill === undefined) return "-";
  const record = records[hill.id];
  return [UI_TEXT.hillLabel(hill.name, hill.kPointM), record === undefined ? "-" : recordLine(record)].join(
    UI_TEXT.punctuation.list,
  );
}

/** How long the pointer rests on a hill before the details follow it: a pointer on its way to the details passes over other hills. */
const HOVER_MS = 150;

type MoveKey = "ArrowUp" | "ArrowDown" | "Home" | "End";

/** The pages of one group of hills: previous, "1 z 3", next. */
function HillPages({
  page,
  count,
  title,
  onPage,
}: {
  page: number;
  count: number;
  title: string;
  onPage: (page: number) => void;
}) {
  const pages = pageCount(count);
  const at = clampPage(page, count);
  const label = `${UI_TEXT.hills.pages}: ${title}`;
  return (
    <nav className="hill-pages" aria-label={label}>
      <button
        type="button"
        className="hill-page-button"
        aria-disabled={at === 0}
        onClick={() => {
          if (at > 0) onPage(at - 1);
        }}
      >
        {UI_TEXT.hills.previous}
      </button>
      <span className="hill-page-number">{UI_TEXT.screenBar.event(at + 1, pages)}</span>
      <button
        type="button"
        className="hill-page-button"
        aria-disabled={at >= pages - 1}
        onClick={() => {
          if (at < pages - 1) onPage(at + 1);
        }}
      >
        {UI_TEXT.hills.next}
      </button>
    </nav>
  );
}

/** The section of one group of hills, with the heading of the second group when there is one. */
function HillGroupSection({ group, title, children }: { group: HillGroup; title: string; children: ReactNode }) {
  return (
    <section className="hill-group" aria-label={title}>
      {group === "original" && <h2 className="hill-group-title">{title}</h2>}
      {children}
    </section>
  );
}

interface ListProps {
  group: HillGroup;
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  pages: TrainingPages;
  onPage: (group: HillGroup, page: number) => void;
  lastHillId: string | null;
  onLastHill: (hillId: string) => void;
  /** The hill whose row is the list's one stop of the Tab key on a computer. */
  activeHillId: string | undefined;
  onHoverHill: (hillId: string) => void;
  onHoverEnd: () => void;
  onMoveHill: (hillId: string, key: MoveKey) => void;
  rowRef: (hillId: string) => (element: HTMLButtonElement | null) => void;
}

/** A hill's row on a phone: the flag and name, the record's line and the K point; a press opens its details. */
function PhoneHillRow({
  hill,
  record,
  main,
  rowRef,
  onOpenHill,
}: {
  hill: HillChoice;
  record: HillRecord | undefined;
  main: boolean;
  rowRef: (element: HTMLButtonElement | null) => void;
  onOpenHill: (hill: HillChoice) => void;
}) {
  return (
    <li className="training-row">
      <button
        type="button"
        className={`row pixel-button training-hill training-hill-phone${record !== undefined ? " has-record" : ""}${main ? " main-action" : ""}`}
        ref={rowRef}
        onClick={() => onOpenHill(hill)}
      >
        <span className="training-hill-main">
          <FlagIcon country={hill.country} />
          <span className="training-hill-text">
            <span className="training-hill-name">{hyphenateName(hill.name)}</span>
            {record !== undefined && <span className="training-hill-record">{recordLine(record)}</span>}
          </span>
        </span>
        <span className="training-hill-k">{UI_TEXT.hills.kPoint(hill.kPointM)}</span>
      </button>
    </li>
  );
}

/** A hill's row on a computer: one line with the K point and the record; a press jumps, pointing shows details. */
function DeskHillRow({
  hill,
  record,
  main,
  tabbable,
  rowRef,
  onPick,
  onLastHill,
  onHoverHill,
  onHoverEnd,
  onMoveHill,
}: {
  hill: HillChoice;
  record: HillRecord | undefined;
  main: boolean;
  tabbable: boolean;
  rowRef: (element: HTMLButtonElement | null) => void;
  onPick: (hill: HillChoice) => void;
  onLastHill: (hillId: string) => void;
  onHoverHill: (hillId: string) => void;
  onHoverEnd: () => void;
  onMoveHill?: (hillId: string, key: MoveKey) => void;
}) {
  return (
    <li className="training-row">
      <button
        type="button"
        className={`row pixel-button training-hill training-hill-desk${main ? " main-action" : ""}`}
        ref={rowRef}
        tabIndex={tabbable ? 0 : -1}
        onClick={() => onPick(hill)}
        onFocus={() => onLastHill(hill.id)}
        onPointerMove={(event) => {
          // A list that appears or scrolls under a mouse at rest reports it too, without a movement.
          if (event.movementX !== 0 || event.movementY !== 0) onHoverHill(hill.id);
        }}
        onPointerLeave={onHoverEnd}
        onKeyDown={
          onMoveHill === undefined
            ? undefined
            : (event) => {
                const key = event.key;
                if (key === "ArrowUp" || key === "ArrowDown" || key === "Home" || key === "End") {
                  event.preventDefault();
                  onMoveHill(hill.id, key);
                }
              }
        }
      >
        <span className="training-hill-main">
          <FlagIcon country={hill.country} />
          <span className="training-hill-name">{hyphenateName(hill.name)}</span>
        </span>
        <span className="training-hill-cells">
          <span className="training-hill-k">{UI_TEXT.hills.kPoint(hill.kPointM)}</span>
          <span className={record === undefined ? "training-hill-record absent" : "training-hill-record"}>
            {record === undefined ? "-" : UI_TEXT.competition.distance(formatDistance(record.distanceM, false))}
          </span>
        </span>
      </button>
    </li>
  );
}

const ignoreRow = () => undefined;

/** Hills as the training list draws them, chosen straight away: used by the list in the menu over a jump. */
export function HillChoiceRows({
  hills,
  records,
  onPick,
}: {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPick: (hill: HillChoice) => void;
}) {
  const wide = useMediaQuery("(min-width: 768px)");
  const touch = useMediaQuery(TOUCH_QUERY);
  const desktop = wide && !touch;
  return (
    <ul className={`training-list ${desktop ? "training-list-desk" : "training-list-phone"}`}>
      {hills.map((hill) => {
        const record = records[hill.id];
        return desktop ? (
          <DeskHillRow
            key={hill.id}
            hill={hill}
            record={record}
            main={false}
            tabbable
            rowRef={ignoreRow}
            onPick={onPick}
            onLastHill={ignoreRow}
            onHoverHill={ignoreRow}
            onHoverEnd={ignoreRow}
          />
        ) : (
          <PhoneHillRow key={hill.id} hill={hill} record={record} main={false} rowRef={ignoreRow} onOpenHill={onPick} />
        );
      })}
    </ul>
  );
}

/** One group of hills, on a phone with its own pages or on a computer with the column heads. */
function HillGroup({
  desktop,
  onPick,
  onOpenHill,
  ...p
}: ListProps & { desktop: boolean; onPick: (hill: HillChoice) => void; onOpenHill: (hill: HillChoice) => void }) {
  const page = clampPage(p.pages[p.group], p.hills.length);
  const visible = pageHills(p.hills, page);
  const selected = p.activeHillId ?? shownHill(visible, p.lastHillId)?.id;
  const title = p.group === "own" ? UI_TEXT.hills.own : UI_TEXT.hills.original;
  return (
    <HillGroupSection group={p.group} title={title}>
      {desktop && (
        <div className="training-head" aria-hidden="true">
          <span className="training-head-hill">{UI_TEXT.hills.columnHill}</span>
          <span className="training-head-cells">
            <span className="training-head-k">{UI_TEXT.hills.kPointLabel}</span>
            <span className="training-head-record">{UI_TEXT.screenBar.record}</span>
          </span>
        </div>
      )}
      <ul className={`training-list ${desktop ? "training-list-desk" : "training-list-phone"}`}>
        {visible.map((hill) => {
          const record = p.records[hill.id];
          const main = hill.id === selected;
          const ref = p.rowRef(hill.id);
          return desktop ? (
            <DeskHillRow
              key={hill.id}
              hill={hill}
              record={record}
              main={main}
              tabbable={p.activeHillId === undefined || hill.id === p.activeHillId}
              rowRef={ref}
              onPick={onPick}
              onLastHill={p.onLastHill}
              onHoverHill={p.onHoverHill}
              onHoverEnd={p.onHoverEnd}
              onMoveHill={p.onMoveHill}
            />
          ) : (
            <PhoneHillRow key={hill.id} hill={hill} record={record} main={main} rowRef={ref} onOpenHill={onOpenHill} />
          );
        })}
      </ul>
      <HillPages page={page} count={p.hills.length} title={title} onPage={(next) => p.onPage(p.group, next)} />
    </HillGroupSection>
  );
}

/** The two groups of hills, each when it has any, as the list or the desk shows them. */
function TrainingGroups({
  desktop,
  own,
  original,
  ...rest
}: Omit<ListProps, "group" | "hills"> & {
  desktop: boolean;
  own: readonly HillChoice[];
  original: readonly HillChoice[];
  onPick: (hill: HillChoice) => void;
  onOpenHill: (hill: HillChoice) => void;
}) {
  return (
    <>
      {own.length > 0 && <HillGroup key="own" desktop={desktop} group="own" hills={own} {...rest} />}
      {original.length > 0 && (
        <HillGroup key="original" desktop={desktop} group="original" hills={original} {...rest} />
      )}
    </>
  );
}

/** The K point, record and jumper of a hill, and whether its record can be watched again. */
function HillRecordList({ hill, record }: { hill: HillChoice; record: HillRecord | undefined }) {
  const holder = holderOf(record);
  return (
    <dl className="hill-details-list">
      <dt>{UI_TEXT.hills.kPointLabel}</dt>
      <dd>{UI_TEXT.competition.distance(String(hill.kPointM))}</dd>
      <dt>{UI_TEXT.screenBar.record}</dt>
      <dd>
        {record === undefined
          ? UI_TEXT.hills.noRecord
          : UI_TEXT.competition.distance(formatDistance(record.distanceM, false))}
      </dd>
      <dt>{UI_TEXT.screenBar.jumper}</dt>
      <dd>{holder ?? "-"}</dd>
    </dl>
  );
}

/** The heading, record and content of a hill's details, on the list screen and on their screen of their own. */
function HillDetails({
  hill,
  record,
  heading: Heading,
  children,
}: {
  hill: HillChoice;
  record: HillRecord | undefined;
  heading: "h2" | "h3";
  children: ReactNode;
}) {
  return (
    <>
      <Heading className="training-detail-name">
        <FlagIcon country={hill.country} />
        <span>{hill.name}</span>
      </Heading>
      <HillRecordList hill={hill} record={record} />
      {children}
    </>
  );
}

/** A note under the training list or a hill's details: what became of the last press. */
function TrainingMessage({ message }: { message: string }) {
  return (
    <p className={message === "" ? "note training-message" : "note error training-message"} role="status">
      {message}
    </p>
  );
}

/** The actions of a chosen hill: jumping there, its record's replay when there is one, and any note of a refusal. */
function HillActions({
  hill,
  record,
  recordReplays,
  onPick,
  onWatch,
  main = true,
}: {
  hill: HillChoice;
  record: HillRecord | undefined;
  recordReplays: RecordReplays | undefined;
  onPick: (hill: HillChoice) => void;
  onWatch: (hill: HillChoice) => void;
  main?: boolean;
}) {
  const watchable = record !== undefined && recordReplays?.hillIds.has(hill.id) === true;
  return (
    <>
      <button
        type="button"
        className={main ? "row pixel-button main-action" : "row pixel-button"}
        onClick={() => onPick(hill)}
      >
        {UI_TEXT.challenge.jump}
      </button>
      {watchable && (
        <button
          type="button"
          className="row pixel-button"
          aria-label={UI_TEXT.hills.watchRecordLabel(UI_TEXT.hillLabel(hill.name, hill.kPointM))}
          onClick={() => onWatch(hill)}
        >
          {UI_TEXT.hills.recordReplay}
        </button>
      )}
    </>
  );
}

/** The files of DSJ2 and their status, for the list screen and the details column. */
function FilesPicker({ files }: { files: TrainingFiles }) {
  const picker = useGameFilesPicker({
    onChooseFiles: files.onChooseFiles,
    onForgetFiles: files.onForgetFiles,
  });
  return (
    <div className="training-files">
      <GameFilesLabel className="row pixel-button file-label" inputRef={picker.inputRef} onFiles={picker.onFiles} />
      <FilesStatus
        gameFiles={files.gameFiles}
        originalCount={files.originalCount}
        filesRemembered={files.filesRemembered}
        onForget={picker.forget}
      />
      <p className={picker.message?.error === true ? "note error" : "note"} role="status">
        {picker.message?.text ?? ""}
      </p>
    </div>
  );
}

/** The details column of the training screen on a computer: the pointed hill, its actions, the files and back. */
function DeskHillDetails({
  hill,
  record,
  recordReplays,
  onPick,
  onWatch,
  onBack,
  files,
}: {
  hill: HillChoice | undefined;
  record: HillRecord | undefined;
  recordReplays: RecordReplays | undefined;
  onPick: (hill: HillChoice) => void;
  onWatch: (hill: HillChoice) => void;
  onBack: () => void;
  files: TrainingFiles;
}) {
  return (
    <section className="training-details" aria-label={UI_TEXT.hills.selected}>
      {hill !== undefined && (
        <HillDetails hill={hill} record={record} heading="h3">
          <HillActions
            hill={hill}
            record={record}
            recordReplays={recordReplays}
            onPick={onPick}
            onWatch={onWatch}
            main={false}
          />
        </HillDetails>
      )}
      <FilesPicker files={files} />
      <div className="training-back">
        <button type="button" className="row pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </section>
  );
}

export interface TrainingScreenProps {
  hills: readonly HillChoice[];
  records: Readonly<Record<string, HillRecord>>;
  onPick: (hill: HillChoice) => void;
  recordReplays?: RecordReplays;
  onBack: () => void;
  focusOnEntry: boolean;
  pages: TrainingPages;
  onPage: (group: HillGroup, page: number) => void;
  lastHillId: string | null;
  onLastHill: (hillId: string) => void;
  focusHillId: string | null;
  onFocusHillDone: () => void;
  /** On a phone, pressing a hill opens its details; on a computer a press jumps at once. */
  onOpenHill: (hill: HillChoice) => void;
  files: TrainingFiles;
}

/** The hills' rows, the pending focus of a returned phone screen, and the pointer and arrow keys of a computer. */
function useHillRows({
  visible,
  lastHillId,
  onLastHill,
  focusHillId,
  onFocusHillDone,
}: {
  visible: readonly HillChoice[];
  lastHillId: string | null;
  onLastHill: (hillId: string) => void;
  focusHillId: string | null;
  onFocusHillDone: () => void;
}) {
  const rowRefs = useRef(new Map<string, HTMLButtonElement>());
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearHover = () => {
    if (hoverTimer.current !== null) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  };
  const hoverHill = (hillId: string) => {
    clearHover();
    hoverTimer.current = setTimeout(() => {
      hoverTimer.current = null;
      onLastHill(hillId);
    }, HOVER_MS);
  };
  useEffect(() => {
    if (focusHillId === null) return;
    const row = rowRefs.current.get(focusHillId);
    if (row !== undefined) {
      row.focus();
      onFocusHillDone();
    }
  }, [focusHillId, onFocusHillDone]);
  useEffect(
    () => () => {
      if (hoverTimer.current !== null) clearTimeout(hoverTimer.current);
    },
    [],
  );
  const rowRef = (hillId: string) => (element: HTMLButtonElement | null) => {
    if (element === null) rowRefs.current.delete(hillId);
    else rowRefs.current.set(hillId, element);
  };
  const moveHill = (hillId: string, key: MoveKey) => {
    const at = visible.findIndex((hill) => hill.id === hillId);
    if (at < 0) return;
    const next =
      key === "Home"
        ? 0
        : key === "End"
          ? visible.length - 1
          : (at + (key === "ArrowDown" ? 1 : -1) + visible.length) % visible.length;
    const hill = visible[next];
    if (hill !== undefined) {
      clearHover();
      rowRefs.current.get(hill.id)?.focus();
    }
  };
  return { rowRef, clearHover, hoverHill, moveHill, selected: shownHill(visible, lastHillId) };
}

/** The hills of both groups, with their pages, for training; the chosen hill's details stand beside on a computer. */
export function TrainingScreen({
  hills,
  records,
  onPick,
  recordReplays,
  onBack,
  focusOnEntry,
  pages,
  onPage,
  lastHillId,
  onLastHill,
  focusHillId,
  onFocusHillDone,
  onOpenHill,
  files,
}: TrainingScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // A return from the details focuses the hill's row, not the heading, even after the pending focus is cleared.
  const [headingOnEntry] = useState(() => focusOnEntry && focusHillId === null);
  useEntryFocus(headingRef, headingOnEntry);
  const wide = useMediaQuery("(min-width: 768px)");
  const touch = useMediaQuery(TOUCH_QUERY);
  const desk = wide && !touch;
  const [message, setMessage] = useNote("");
  const onWatch = (hill: HillChoice) => setMessage(recordReplays?.onWatch(hill) ?? "");
  const groups = hillsByGroup(hills);
  const ownPage = pageHills(groups.own, clampPage(pages.own, groups.own.length));
  const originalPage = pageHills(groups.original, clampPage(pages.original, groups.original.length));
  const visible = [...ownPage, ...originalPage];
  const {
    rowRef,
    clearHover,
    hoverHill,
    moveHill,
    selected: detail,
  } = useHillRows({
    visible,
    lastHillId,
    onLastHill,
    focusHillId,
    onFocusHillDone,
  });
  const bar = { name: UI_TEXT.screenBar.record, value: recordSummary(detail, records) };
  const listProps = {
    records,
    pages,
    onPage,
    lastHillId,
    onLastHill,
    activeHillId: desk ? detail?.id : undefined,
    onHoverHill: hoverHill,
    onHoverEnd: clearHover,
    onMoveHill: moveHill,
    rowRef,
  };

  if (desk) {
    return (
      <ScreenFrame
        title={UI_TEXT.menu.training}
        headingRef={headingRef}
        bottom={bar}
        className="training-screen training-screen-desk"
      >
        <h2 className="training-subtitle">{UI_TEXT.hills.choose}</h2>
        <div className="training-desk">
          <div className="training-list-column">
            <TrainingGroups
              desktop
              own={groups.own}
              original={groups.original}
              onPick={onPick}
              onOpenHill={onOpenHill}
              {...listProps}
            />
            <TrainingMessage message={message} />
          </div>
          <DeskHillDetails
            hill={detail}
            record={detail === undefined ? undefined : records[detail.id]}
            recordReplays={recordReplays}
            onPick={onPick}
            onWatch={onWatch}
            onBack={onBack}
            files={files}
          />
        </div>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame title={UI_TEXT.menu.training} headingRef={headingRef} bottom={bar} className="training-screen">
      <h2 key="title" className="training-subtitle">
        {UI_TEXT.hills.choose}
      </h2>
      <TrainingGroups
        desktop={false}
        own={groups.own}
        original={groups.original}
        onPick={onPick}
        onOpenHill={onOpenHill}
        {...listProps}
      />
      <TrainingMessage key="message" message={message} />
      <div key="actions" className="training-actions">
        <FilesPicker files={files} />
        <button type="button" className="row pixel-button" onClick={onBack}>
          {UI_TEXT.back}
        </button>
      </div>
    </ScreenFrame>
  );
}

export interface HillDetailsProps {
  hill: HillChoice;
  record: HillRecord | undefined;
  recordReplays?: RecordReplays;
  onPick: (hill: HillChoice) => void;
  onBack: () => void;
  focusOnEntry: boolean;
}

/** A hill's details on a phone: its K point, record and jumper, the jump, its record's replay and the way back. */
export function HillDetailsScreen({ hill, record, recordReplays, onPick, onBack, focusOnEntry }: HillDetailsProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEntryFocus(headingRef, focusOnEntry);
  const [message, setMessage] = useNote("");
  const onWatch = (chosen: HillChoice) => setMessage(recordReplays?.onWatch(chosen) ?? "");
  return (
    <ScreenFrame title={UI_TEXT.menu.training} headingRef={headingRef} className="training-screen">
      <HillDetails hill={hill} record={record} heading="h2">
        <div className="training-actions">
          <HillActions hill={hill} record={record} recordReplays={recordReplays} onPick={onPick} onWatch={onWatch} />
          <TrainingMessage message={message} />
          <button type="button" className="row pixel-button" onClick={onBack}>
            {UI_TEXT.back}
          </button>
        </div>
      </HillDetails>
    </ScreenFrame>
  );
}
