/** Holds one live value of a kind that must be closed when a screen leaves, safely under React's strict mode. */
export interface LinkSlot<Link> {
  /** The link for this key, created once; a second call for the same key before the deferred close takes it back. */
  acquire: (key: string, create: () => Link) => Link;
  /** Closes the link after the current turn unless the slot takes it back first. */
  release: (key: string) => void;
  /** Closes the link at once, whatever key it has. */
  discard: () => void;
}

/**
 * React strict mode runs an effect, its cleanup and the effect again in one turn. A slot closes on the next
 * microtask, so the second run takes the same link back instead of opening another socket; a real unmount closes
 * it a moment later, and another key closes the old link and creates the new one.
 */
export function createLinkSlot<Link>(
  close: (link: Link) => void,
  later: (run: () => void) => void = (run) => queueMicrotask(run),
): LinkSlot<Link> {
  let held: { readonly key: string; readonly link: Link } | null = null;
  let pending: { readonly key: string; readonly link: Link; readonly token: number } | null = null;
  let token = 0;

  return {
    acquire: (key, create) => {
      if (held?.key === key) {
        pending = null;
        token += 1;
        return held.link;
      }
      if (held !== null) {
        const previous = held.link;
        held = null;
        pending = null;
        token += 1;
        close(previous);
      }
      const link = create();
      held = { key, link };
      return link;
    },
    release: (key) => {
      if (held === null || held.key !== key || pending !== null) return;
      const mine = held;
      const mineToken = ++token;
      pending = { key, link: mine.link, token: mineToken };
      later(() => {
        if (pending === null || pending.token !== mineToken || held !== mine) return;
        held = null;
        pending = null;
        close(mine.link);
      });
    },
    discard: () => {
      pending = null;
      token += 1;
      if (held === null) return;
      const previous = held.link;
      held = null;
      close(previous);
    },
  };
}
