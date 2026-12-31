import type { Page } from "@playwright/test";

/** A phone set to larger text, as its browser shows it: every font size of the page as it is, times `factor`. */
export async function enlargeText(page: Page, factor: number): Promise<void> {
  await page.evaluate((by) => {
    const elements = [...document.querySelectorAll<HTMLElement>("body *")];
    const sizes = elements.map((element) => Number(getComputedStyle(element).fontSize.replace("px", "")));
    elements.forEach((element, i) => element.style.setProperty("font-size", `${(sizes[i] ?? 0) * by}px`));
  }, factor);
}

/**
 * Looks at the page as laid out and lists what a player would see as broken: a page that scrolls sideways, an
 * element that sticks out of the page, text cut off by its box or spilling out of it, and blocks drawn on top of
 * one another. An empty list means the layout holds. Elements hidden for screen readers only (`.sr-only`) are
 * left out: they are one pixel large by design, and a rule that draws one is a problem of its own. Left out too is a
 * text marked `data-ellipsis` that ends in an ellipsis where it has no room (a name in the competition table): it keeps
 * its full form for screen readers, and the full name shows elsewhere in the game.
 */
export async function layoutProblems(page: Page): Promise<string[]> {
  return [
    ...(await boxProblems(page)),
    ...(await headerProblems(page)),
    ...(await columnProblems(page)),
    ...(await drawnHiddenTexts(page)),
    ...(await brokenWords(page)),
  ];
}

/**
 * Words divided at the end of a line where nothing marks that they may be: no hyphen, soft hyphen, dash or slash
 * stands before the break. The browser's own hyphenation is off for the look, because it depends on the
 * dictionaries of the browser: without one the word breaks at any letter.
 */
async function brokenWords(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("* { hyphens: manual !important; }");
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    const broken: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const holder = node.parentElement;
      if (holder?.closest(".sr-only, option, script, style") !== null) continue;
      const style = getComputedStyle(holder);
      // Letters that the reader set wider apart may divide a word: everything can still be read.
      if (Number(style.letterSpacing.replace("px", "")) > 1) continue;
      if (style.visibility === "hidden" || holder.getBoundingClientRect().width <= 1) continue;
      for (const { 0: part, index } of (node.textContent ?? "").matchAll(/[\p{L}\p{N}]+/gu)) {
        // Japanese is written without spaces and breaks between any two signs.
        if (!/^[\p{Script=Latin}\p{N}]+$/u.test(part)) continue;
        // A web or e-mail address longer than the line breaks where it must; a hyphen there would change it.
        const text = node.textContent ?? "";
        if (/[@./]$/.test(text.slice(0, index)) || /^[@./][^ ]/.test(text.slice(index + part.length))) continue;
        // A letter after a soft hyphen can have a second box, the hyphen drawn at the end of the line before.
        const lineOf = (at: number): number => {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 1);
          return Math.round(Array.from(range.getClientRects()).at(-1)?.top ?? 0);
        };
        if (lineOf(index) !== lineOf(index + part.length - 1))
          broken.push(`the word "${part}" is broken in <${holder.tagName.toLowerCase()} class="${holder.className}">`);
      }
    }
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((other) => other !== sheet);
    return broken;
  });
}

/** Texts for screen readers only that another rule draws on the screen. */
function drawnHiddenTexts(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll(".sr-only"))
      .filter((text) =>
        ["display", "clip-path"].some((name) =>
          ["contents", "none"].includes(getComputedStyle(text).getPropertyValue(name)),
        ),
      )
      .map((text) => `the hidden text "${text.textContent.trim()}" is drawn`),
  );
}

/**
 * Rows of a competition's or the daily table that leave the columns of their header, neighbouring values on one
 * line closer than a readable gap, and values that end beside the end of their header or of the table. The rows may
 * be grids of their own, so one rule for a phone's two lines left in force on a computer moves every value under
 * another header. Only a header drawn in one line names columns; the two lines of a phone do not.
 */
function columnProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const MIN_GAP_PX = 8;
    const boxes = (row: Element): DOMRect[] =>
      Array.from(row.children, (cell) => cell.getBoundingClientRect()).filter((box) => box.width > 0);
    const inOneLine = (cells: readonly DOMRect[]): boolean =>
      Math.max(...cells.map((box) => box.top)) < Math.min(...cells.map((box) => box.bottom));
    const drawn = (cell: Element): DOMRect[] => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const holder = node.parentElement;
        if (holder?.closest(".sr-only") !== null) continue;
        if (holder.getBoundingClientRect().width <= 1 || (node.textContent ?? "").trim() === "") continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...range.getClientRects());
      }
      return rects;
    };
    const drawnRight = (cell: Element): number => Math.max(...drawn(cell).map((rect) => rect.right));
    const looseEnds = (table: Element, header: Element, row: Element): string[] =>
      Array.from(row.children).flatMap((cell, index) => {
        const title = header.children[index];
        if (title === undefined || getComputedStyle(cell).textAlign !== "right" || drawn(cell).length === 0) return [];
        const last = index === row.children.length - 1;
        const end = last ? table.getBoundingClientRect().right : drawnRight(title);
        return Math.abs(drawnRight(cell) - end) <= 3
          ? []
          : [
              `the value "${cell.textContent.trim()}" ends ${Math.round(end - drawnRight(cell))} px from its column's end`,
            ];
      });
    const closeValues = (row: Element): string[] => {
      const cells = Array.from(row.children);
      return cells.slice(1).flatMap((second, index) => {
        const first = cells[index] ?? second;
        const gaps = drawn(first).flatMap((a) =>
          drawn(second)
            .filter((b) => Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > Math.min(a.height, b.height) / 2)
            .map((b) => b.left - a.right),
        );
        const gap = gaps.length === 0 ? null : Math.min(...gaps);
        return gap !== null && gap < MIN_GAP_PX
          ? [
              `the values "${first.textContent.trim()}" and "${second.textContent.trim()}" stand ${Math.round(gap)} px apart`,
            ]
          : [];
      });
    };
    return Array.from(document.querySelectorAll(".contest-table, .challenge-table")).flatMap((table) => {
      const header = table.querySelector("thead tr");
      const columns = header === null ? [] : boxes(header);
      const rowSelector = table.matches(".challenge-table") ? "tbody .challenge-row" : "tbody .contest-row";
      const rows = Array.from(table.querySelectorAll("tbody tr"));
      if (columns.length === 0 || !inOneLine(columns)) return rows.flatMap(closeValues);
      return [
        ...Array.from(table.querySelectorAll(rowSelector)).flatMap((row) => {
          const cells = boxes(row);
          const placed = cells.every((box, i) => Math.abs(box.right - (columns[i]?.right ?? Infinity)) <= 2);
          return placed && inOneLine(cells)
            ? []
            : [`the row "${row.textContent.trim()}" leaves the columns of its header`];
        }),
        ...(header === null ? [] : [header, ...rows].flatMap((row) => looseEnds(table, header, row))),
        ...rows.flatMap(closeValues),
      ];
    });
  });
}

/** Tables whose rows end a cell of the same column at different x positions. */
export function cellEndProblems(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll(".contest-table")).flatMap((table) => {
      const rows = Array.from(table.querySelectorAll("tbody .contest-row"));
      const ends = rows.map((row) =>
        Array.from(row.children, (cell) => Math.round(cell.getBoundingClientRect().right)),
      );
      const columns = Math.max(0, ...ends.map((row) => row.length));
      return Array.from({ length: columns }, (_, index) => {
        const found = new Set(ends.map((row) => row[index]));
        return found.size <= 1 ? [] : [`cell ${index + 1} of a row ends at ${[...found].join(", ")}`];
      }).flat();
    }),
  );
}

/**
 * Column headers that run into each other, as drawn. Their texts can sit in spans, which the measures of the boxes
 * hold against themselves, so a header too long for its column would pass them.
 */
function headerProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    /** Two headers nearer than this read as one word. */
    const GAP_PX = 2;
    const drawn = (cell: Element): DOMRect[] => {
      const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
      const rects: DOMRect[] = [];
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        // A text kept for screen readers alone sits in a box of one pixel.
        const holder = node.parentElement?.getBoundingClientRect();
        if (holder === undefined || holder.width <= 1 || (node.textContent ?? "").trim() === "") continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        rects.push(...range.getClientRects());
      }
      return rects;
    };
    const meet = (a: DOMRect, b: DOMRect): boolean =>
      b.left - a.right < GAP_PX && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1;
    const name = (cell: Element): string => `"${cell.textContent.trim()}"`;
    return Array.from(document.querySelectorAll("thead tr")).flatMap((row) => {
      const cells = Array.from(row.children).filter((cell) => drawn(cell).length > 0);
      return cells.slice(1).flatMap((second, index) => {
        const first = cells[index] ?? second;
        const touching = drawn(first).some((a) => drawn(second).some((b) => meet(a, b)));
        return touching ? [`the headers ${name(first)} and ${name(second)} run into each other`] : [];
      });
    });
  });
}

/** Selectors of the parts over the jump picture that the overlay audit looks at. */
const OVERLAY_PARTS = [
  ".screen-note",
  ".keep-note",
  ".held-note",
  ".record-band",
  ".touch-pad",
  ".touch-extra-button",
  ".pause-button",
  ".after-jump-hints .hint-button",
  ".skip-button",
  ".replay-controls input",
  ".live-plate",
  ".replay-controls button",
  ".replay-controls .replay-note",
  ".replay-controls .replay-bar-time",
].join(",");

/** What blocks an overlap check looks at and which of them count. */
interface OverlapScope {
  selector: string;
  /** Looks under the first match of this; the whole page when absent. */
  root?: string;
  /** Leaves out blocks inside any of these. */
  ignoreWithin?: string;
  /** Leaves out blocks matching this. */
  ignoreMatching?: string;
  /** Overlay parts are also left out when hidden by display or opacity; screen blocks when hidden for screen readers. */
  overlay: boolean;
  /** How many characters of a block's name the messages keep. */
  nameChars: number;
  /** Ignores blocks in different layers of a screen: its content scrolls, its bar stands apart. */
  separateLayers: boolean;
}

/** Pairs of blocks whose boxes share more than a slack pixel across and down. */
function overlapProblems(page: Page, scope: OverlapScope): Promise<string[]> {
  return page.evaluate((check) => {
    const SLACK_PX = 1;
    const name = (element: Element): string =>
      `<${element.tagName.toLowerCase()}> "${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, check.nameChars)}"`;
    const root = (check.root === undefined ? null : document.querySelector(check.root)) ?? document;
    const shown = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 1 || rect.height <= 1) return false;
      const style = getComputedStyle(element);
      if (style.visibility === "hidden") return false;
      if (check.overlay) return style.display !== "none" && style.opacity !== "0";
      return element.closest(".sr-only") === null;
    };
    const blocks = Array.from(root.querySelectorAll(check.selector)).filter(
      (block) =>
        shown(block) &&
        (check.ignoreMatching === undefined || !block.matches(check.ignoreMatching)) &&
        (check.ignoreWithin === undefined || block.closest(check.ignoreWithin) === null),
    );
    const layerOf = (element: Element): Element | null =>
      element.closest(".screen-frame > .screen, .screen-frame > .screen-bar");
    const problems: string[] = [];
    for (const [index, first] of blocks.entries()) {
      for (const second of blocks.slice(index + 1)) {
        if (first.contains(second) || second.contains(first)) continue;
        if (check.separateLayers) {
          const firstLayer = layerOf(first);
          const secondLayer = layerOf(second);
          if (firstLayer !== null && secondLayer !== null && firstLayer !== secondLayer) continue;
        }
        const a = first.getBoundingClientRect();
        const b = second.getBoundingClientRect();
        const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (overlapX > SLACK_PX && overlapY > SLACK_PX) {
          problems.push(
            `${name(first)} and ${name(second)} overlap by ${Math.round(overlapX)} x ${Math.round(overlapY)} px`,
          );
        }
      }
    }
    return problems;
  }, scope);
}

/** Problems of the screen's boxes: overflow and blocks drawn on top of one another. */
async function boxProblems(page: Page): Promise<string[]> {
  const own = await page.evaluate(() => {
    const SLACK_PX = 1;
    const problems: string[] = [];
    const root = document.documentElement;
    const name = (element: Element): string =>
      `<${element.tagName.toLowerCase()}> "${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 40)}"`;
    const shown = (element: Element): boolean => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return rect.width > 1 && rect.height > 1 && style.visibility !== "hidden" && element.closest(".sr-only") === null;
    };
    /** Inside a text allowed to end in an ellipsis: its parts may run past its box, which cuts them off. */
    const ellipsed = (element: Element): boolean => {
      const holder = element.closest("[data-ellipsis]");
      return holder !== null && getComputedStyle(holder).textOverflow === "ellipsis";
    };
    /** What is cut off by the element's own box, from too wide a child to text spilling past it. */
    const cutProblems = (element: Element, rect: DOMRect): string[] => {
      if (element === root || element === document.body) return [];
      const style = getComputedStyle(element);
      // An unseen box (the list over the flag of the menu) draws nothing that could be cut.
      const cuts = style.opacity !== "0" && (style.overflowX !== "visible" || style.overflowY !== "visible");
      const scrolls = style.overflowY === "auto" || style.overflowY === "scroll";
      const tooWide = element.scrollWidth > element.clientWidth + SLACK_PX;
      const tooTall = element.scrollHeight > element.clientHeight + SLACK_PX;
      const intended = ellipsed(element) && !tooTall;
      const found =
        cuts && (tooWide || (tooTall && !scrolls)) && !intended ? [`${name(element)} cuts off its content`] : [];
      // Text of the element itself, measured as drawn: it must stay inside the element's box.
      const ownText = Array.from(element.childNodes).filter(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() !== "",
      );
      for (const node of ownText) {
        const range = document.createRange();
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        if (text.left < rect.left - SLACK_PX || text.right > rect.right + SLACK_PX) {
          found.push(
            `text spills out of ${name(element)} by ${Math.round(Math.max(rect.left - text.left, text.right - rect.right))} px`,
          );
        }
      }
      return found;
    };

    if (root.scrollWidth > root.clientWidth) {
      problems.push(`the page scrolls sideways by ${root.scrollWidth - root.clientWidth} px`);
    }

    for (const element of document.querySelectorAll("body *")) {
      if (!shown(element)) continue;
      if (element.parentElement !== null && ellipsed(element.parentElement)) continue;
      const rect = element.getBoundingClientRect();
      if (rect.left < -SLACK_PX || rect.right > root.clientWidth + SLACK_PX) {
        problems.push(
          `${name(element)} sticks out of the page (${Math.round(rect.left)} to ${Math.round(rect.right)} px)`,
        );
      }
      problems.push(...cutProblems(element, rect));
    }
    return problems;
  });
  return [
    ...own,
    ...(await overlapProblems(page, {
      selector: "h1, h2, p, legend, button, label, canvas",
      root: '[aria-modal="true"], .held-veil',
      ignoreMatching: ".wide .touch-pad",
      ignoreWithin:
        ".after-jump-hints, .replay-controls, .game .touch-pad, .pause-button, .keep-note, .screen-note, .record-band",
      overlay: false,
      nameChars: 40,
      separateLayers: true,
    })),
  ];
}

/**
 * Pointer targets against WCAG 2.5.8: each is at least 24 by 24 CSS pixels, or a circle of that diameter around
 * its middle touches no other target and no such circle of another undersized one. Also lists targets that do not
 * receive the pointer in their middle, that is, something lies on top of them. A hidden input is measured by the
 * label that shows it.
 */
export function targetProblems(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const MIN_PX = 24;
    const problems: string[] = [];
    const controls = Array.from(document.querySelectorAll("button, a[href], input, select, textarea, [role=button]"))
      .map((control) => control.closest("label") ?? control)
      .filter((control, index, all) => all.indexOf(control) === index)
      // An inert control is out of use on purpose (covered by the pause controls), so it is not a target.
      .filter((control) => control.closest("[inert]") === null)
      .filter((control) => {
        const rect = control.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && getComputedStyle(control).visibility !== "hidden";
      });
    const name = (element: Element): string =>
      `"${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 40)}"`;
    const middle = (rect: DOMRect) => ({ x: rect.x + rect.width / 2, y: rect.y + rect.height / 2 });
    const small = (rect: DOMRect): boolean => rect.width < MIN_PX || rect.height < MIN_PX;
    /** Distance from a point to the nearest point of a box; zero inside it. */
    const distance = (point: { x: number; y: number }, rect: DOMRect): number =>
      Math.hypot(
        Math.max(rect.left - point.x, 0, point.x - rect.right),
        Math.max(rect.top - point.y, 0, point.y - rect.bottom),
      );

    for (const control of controls) {
      const rect = control.getBoundingClientRect();
      if (control.matches('input[type="range"]') && (rect.width < 44 || rect.height < 44)) {
        problems.push(
          `${name(control)} is ${Math.round(rect.width)} x ${Math.round(rect.height)} px, smaller than 44 px for a range`,
        );
      }
      const centre = middle(rect);
      // A control outside the visible part of its scrolling screen is not on screen to be covered; it comes into
      // view as the content scrolls.
      const scroller = control.closest(".screen-frame > .screen");
      const shown =
        !(scroller instanceof HTMLElement) ||
        (() => {
          const clip = scroller.getBoundingClientRect();
          return centre.x >= clip.left && centre.x <= clip.right && centre.y >= clip.top && centre.y <= clip.bottom;
        })();
      // Nothing is hit outside the window, nor in its last part pixel: such a control is not on screen to be covered.
      const hit = shown ? document.elementFromPoint(centre.x, centre.y) : null;
      if (hit !== null && !control.contains(hit)) {
        problems.push(`${name(control)} is covered in its middle by <${hit.tagName.toLowerCase()}>`);
      }
      if (!small(rect)) continue;
      for (const other of controls) {
        if (other === control) continue;
        const otherRect = other.getBoundingClientRect();
        const tooClose = small(otherRect)
          ? Math.hypot(centre.x - middle(otherRect).x, centre.y - middle(otherRect).y) < MIN_PX
          : distance(centre, otherRect) < MIN_PX / 2;
        if (tooClose) {
          problems.push(
            `${name(control)} is ${Math.round(rect.width)} x ${Math.round(rect.height)} px and too close to ${name(other)}`,
          );
        }
      }
    }
    return problems;
  });
}

/**
 * Lists with a value that does not fit when chosen: the box of a select cuts its text without scrolling, which the
 * measures of `layoutProblems` do not see. Each value is put in the box in turn, because in some engines the box
 * takes its width from the chosen one; no event is sent, and the list is left as it was. A list that lies unseen over
 * a picture (the flag of the menu) shows no text, so it cuts none.
 */
export function clippedChoices(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const measure = document.createElement("canvas").getContext("2d");
    if (measure === null) throw new Error("no canvas to measure text with");
    const pixels = (length: string): number => Number(length.replace("px", ""));
    const clipped: string[] = [];
    for (const select of document.querySelectorAll("select")) {
      const style = getComputedStyle(select);
      if (select.clientWidth === 0 || style.opacity === "0") continue;
      measure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const padding = pixels(style.paddingLeft) + pixels(style.paddingRight);
      const chosen = select.selectedIndex;
      for (const [index, { textContent }] of Array.from(select.options).entries()) {
        select.selectedIndex = index;
        const room = select.clientWidth - padding;
        const needed = measure.measureText(textContent).width;
        if (needed <= room + 1) continue;
        clipped.push(
          `the list showing "${textContent}" has ${Math.round(room)} px for ${Math.round(needed)} px of text`,
        );
      }
      select.selectedIndex = chosen;
    }
    return clipped;
  });
}

/**
 * The captions, plates, buttons and notes over the jump picture and around it: no two of them may cover one
 * another, and each stands inside the window. An empty list means the screen holds.
 */
export async function jumpOverlayProblems(page: Page): Promise<string[]> {
  const outside = await page.evaluate((selector) => {
    const SLACK_PX = 1;
    const name = (element: Element): string =>
      `<${element.tagName.toLowerCase()}> "${(element.getAttribute("aria-label") ?? element.textContent).trim().slice(0, 36)}"`;
    const parts = Array.from(document.querySelectorAll(selector)).filter((element) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return (
        rect.width > 1 &&
        rect.height > 1 &&
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        style.opacity !== "0"
      );
    });
    const problems: string[] = [];
    for (const element of parts) {
      const rect = element.getBoundingClientRect();
      if (
        rect.left < -SLACK_PX ||
        rect.top < -SLACK_PX ||
        rect.right > innerWidth + SLACK_PX ||
        rect.bottom > innerHeight + SLACK_PX
      ) {
        problems.push(`${name(element)} sticks out of the window`);
      }
    }
    return problems;
  }, OVERLAY_PARTS);
  return [
    ...outside,
    ...(await overlapProblems(page, {
      selector: OVERLAY_PARTS,
      // The unseen halves of the whole-screen steering cover everything on purpose; they draw nothing.
      ignoreMatching: ".wide .touch-pad",
      overlay: true,
      nameChars: 36,
      separateLayers: false,
    })),
  ];
}
