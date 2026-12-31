/** The sheets asked for, by address; a sheet that did not arrive is forgotten, so trying again asks again. */
const asked = new Map<string, Promise<void>>();

const insert = (href: string): Promise<void> =>
  new Promise((resolve, reject) => {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = href;
    link.addEventListener("load", () => resolve());
    link.addEventListener("error", () => {
      link.remove();
      asked.delete(href);
      reject(new Error(`Stylesheet not loaded: ${href}`));
    });
    // Before the application's own sheet, so a rule of this one wins by its weight and never by coming later.
    document.head.prepend(link);
  });

/**
 * Puts a stylesheet in the page and tells when it has arrived; nothing for an empty address. A screen is drawn only
 * after that. A sheet React draws with its screen holds the whole drawing back until it arrives, and the updates
 * waiting with it run at every new try, with the write of the save among them.
 */
export function loadStylesheet(href: string): Promise<void> {
  if (href === "") return Promise.resolve();
  const loading = asked.get(href) ?? insert(href);
  asked.set(href, loading);
  return loading;
}
