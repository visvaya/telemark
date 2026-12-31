import { useEffect, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { GAME_VERSION } from "../game/version";
import { UI_TEXT } from "../text/ui-text";

/** What the bar under the scrolling content holds: a name and a value, or the main action. */
type ScreenBar = { readonly name: ReactNode; readonly value: ReactNode } | { readonly action: ReactNode };

/** The bottom bar of a screen that only names the version of the game. */
export function versionBar(): { name: string; value: string } {
  return { name: UI_TEXT.screenBar.version, value: GAME_VERSION };
}

interface Props {
  /** Heading of the screen, unless `header` draws the heading itself (the main menu). */
  title?: ReactNode;
  /** One line under the title, before the rule. */
  subtitle?: ReactNode;
  /** A complete header in place of `title` and `subtitle`, such as the main menu's title line. */
  header?: ReactNode;
  /** The bar along the bottom: what is now or next, or the main action. */
  bottom?: ScreenBar;
  /** A note that belongs to the screen as a whole, drawn under the rule on every screen of a room. */
  notice?: ReactNode;
  /** Additional class for the scrolling element. */
  className?: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  headingDescribedBy?: string;
  children: ReactNode;
}

/** Keys that scroll a page and move focus or a value inside a field instead. */
const FIELD = "input, select, textarea, [contenteditable='true']";
const ACTIVATES = "button, a[href], summary, [role='button'], [role='checkbox'], [role='radio'], [role='switch']";

/** The top the scrolling content moves to for a scroll key, or null for any other key. */
function scrollTopForKey(scroll: HTMLElement, event: KeyboardEvent): number | null {
  const page = scroll.clientHeight * 0.9;
  const key = event.key;
  if (key === "PageDown" || (key === " " && !event.shiftKey)) return scroll.scrollTop + page;
  if (key === "PageUp" || (key === " " && event.shiftKey)) return scroll.scrollTop - page;
  if (key === "ArrowDown") return scroll.scrollTop + 48;
  if (key === "ArrowUp") return scroll.scrollTop - 48;
  if (key === "Home") return 0;
  if (key === "End") return scroll.scrollHeight;
  return null;
}

/**
 * The frame every menu screen stands in: the backdrop and thin yellow frame, the heading and rule, the scrolling
 * content, and the bar at the bottom that stays in sight. The heading takes the keyboard focus when a caller asks
 * for it; the frame itself keeps the page still and lets the keys scroll the content.
 */
export function ScreenFrame({
  title,
  subtitle,
  header,
  bottom,
  notice,
  className,
  headingRef,
  headingDescribedBy,
  children,
}: Props) {
  const scrollRef = useRef<HTMLElement>(null);
  // A new screen starts at its top, before the first paint.
  useLayoutEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      const target = event.target;
      if (target instanceof Element && target.closest(FIELD)) return;
      if (event.key === " " && target instanceof Element && target.closest(ACTIVATES)) return;
      const scroll = scrollRef.current;
      // A screen behind a dialog is inert and stays where it is while the dialog has the keys.
      const inert = scroll?.closest("[inert]") !== null;
      if (!scroll || inert || scroll.scrollHeight <= scroll.clientHeight) return;
      const top = scrollTopForKey(scroll, event);
      if (top === null) return;
      scroll.scrollTop = top;
      event.preventDefault();
    };
    globalThis.addEventListener("keydown", onKey);
    return () => globalThis.removeEventListener("keydown", onKey);
  }, []);
  const bar =
    bottom === undefined ? null : "action" in bottom ? (
      <footer className="screen-bar screen-bar-action">{bottom.action}</footer>
    ) : (
      <footer className="screen-bar">
        <span className="screen-bar-name">{bottom.name}</span>
        <span className="screen-bar-value">{bottom.value}</span>
      </footer>
    );
  return (
    <div className="screen-frame">
      <main className={className === undefined ? "screen" : `screen ${className}`} ref={scrollRef}>
        {header ?? (
          <header className="screen-header">
            <h1 className="screen-title" tabIndex={-1} ref={headingRef} aria-describedby={headingDescribedBy}>
              {title}
            </h1>
            {subtitle !== undefined && <p className="screen-subtitle">{subtitle}</p>}
          </header>
        )}
        <hr className="rule" />
        {notice}
        {children}
      </main>
      {bar}
    </div>
  );
}
