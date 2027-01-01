// Nothing moves under the finger. Whatever a check does, this looks at each frame where everything stands that can be
// pressed. It knows no button by its name, so one that somebody adds later is looked at too.
import { type BrowserContext, test as base, expect, type Page } from "@playwright/test";

/** Whatever can be pressed. */
export const CAN = "button, a[href], input, textarea, select, summary, label, [role=button]";

/** Runs in the page. `moved` tells. */
function look(CAN: string) {
  /** `does`: what a button was called while it could be pressed, and where a link leads. */
  type Place = { does?: string | undefined; name: string; x: number; y: number; width: number; height: number; layer: Element | null };
  /** Since the owner went on: where each one stood, also one that is gone. */
  const places = new Map<Element, Place>();
  const layers = new WeakMap<Element, Element | null>();
  /** Which of the two links in the bar it is. One that is gone has no place in the page that would tell. */
  const isLink = new WeakMap<Element, string>();
  let last = { top: 0, height: 0 };
  let fonts = 0;
  /** What was pressed last in the bar, where the window had it, and whether it led to another screen. */
  let left: { name: string; box: DOMRect; isGone: boolean; by: Element } | undefined;
  const nameOf = (one: Element) => (one.textContent ?? "").trim();
  /** Next after Next is the only one that takes the place of the pressed one. page.tsx ignores the second click of a double one. */
  const isSame = (a: string, b: string) => a === b || (/next$/i.test(a) && /next$/i.test(b));
  /** After the last question Change and Approve come where To the end and Next were. Each only opens a window, so a late press changes nothing. */
  const onlyOpens = (by: Element, one: Element) => by.matches(".to-next, .to-end") && one.matches(".act > .ask, .act > .yes");
  const tell = (says: string) => void (window as unknown as { moved: (says: string) => void }).moved(`${location.hash}: ${says}`);

  /** What it scrolls with: nothing for the page itself. */
  const layerOf = (one: Element): Element | null => {
    if (!layers.has(one)) {
      let at: Element | null = one;
      while (at && !["sticky", "fixed"].includes(getComputedStyle(at).position)) at = at.parentElement;
      layers.set(one, at);
    }
    return layers.get(one) ?? null;
  };
  /** The page that a row or “Go to it” of a window opens may have the Copy of its ID where that was. It changes nothing in the plan. */
  const isCopy = (by: Element, one: Element) => by.matches(".pop .to-page, .not-saved .state .link") && one.matches(".pop .id-row > button");
  /**
   * The way of a decision, in the text of the page that a row or “Go to it” opened. After a late press Undo stands beside it for five
   * seconds, before anything goes out: approval.spec.ts looks at that.
   */
  const hasUndo = (one: Element) => one.matches(".pop .uses > .use");
  /** A row of a long Setup, where Approve of the window was. It only opens a window, and that holds no yes back. */
  const isSetup = (by: Element, one: Element) => by.matches(".pop.sure .main") && one.matches(".progress .part-of > .to-page");
  /**
   * Undo of one press, and what stood in its place: the head of its card, Change or Answer. Those only open something. Whatever sends
   * may never stand there.
   */
  const isUndo = (one: Element, other: Element) => {
    const opens = (it: Element) => it.matches(".one > .cover, .shares > [aria-expanded]");
    return (one.matches(".undo-one") && opens(other)) || (other.matches(".undo-one") && opens(one));
  };
  /** The one box in a layer that scrolls, when this stands in it. */
  const boxOf = (one: Element, layer: Element): Element | undefined => {
    for (let at = one.parentElement; at && layer.contains(at); at = at.parentElement) {
      if (at.scrollHeight > at.clientHeight && getComputedStyle(at).overflowY === "auto") return at;
    }
    return undefined;
  };
  const placeOf = (one: Element): Place => {
    const { x, y, width, height } = one.getBoundingClientRect();
    const layer = layerOf(one);
    const box = layer ? boxOf(one, layer) : document.scrollingElement;
    const name = `${one.tagName.toLowerCase()} "${(one.getAttribute("aria-label") ?? one.textContent ?? "").trim().slice(0, 50)}"`;
    // Scrolling moves the page, and not what stands in it.
    return { name, x: x + (box?.scrollLeft ?? 0), y: y + (box?.scrollTop ?? 0), width, height, layer };
  };
  const meet = (a: Place, b: Place) =>
    a.layer === b.layer && Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 1;
  /** How many rows were there when they asked for more. */
  let rows: number | undefined;
  const rowsNow = () => document.querySelectorAll(".project .go").length;
  const forget = () => {
    places.clear();
    last = { top: 0, height: 0 };
  };

  /**
   * After the yes the progress comes, and it goes again when the yes didn't go out, or after Undo or Stop. Its Setup folds once it is
   * done. The owner asked for that. It is another page at the same address: it never changes during a press, and takes none for a
   * moment. approval.spec.ts looks at that.
   */
  const turnOf = () => {
    const page = document.querySelector<HTMLElement>("main.approval[data-is]");
    return page && `${page.dataset.is} ${page.querySelector<HTMLElement>(".progress")?.dataset.is}`;
  };
  let turn = turnOf();

  const frame = () => {
    requestAnimationFrame(frame);
    // They asked for more rows, and here they are, in each project. Until then nothing moves. What comes there only opens something.
    if (rows !== undefined && rows !== rowsNow()) {
      forget();
      rows = undefined;
    }
    const is_ = turnOf();
    if (turn && is_ && turn !== is_) {
      forget();
      // Right after the yes nothing may lie where Approve was. When the progress goes again, that press is long over.
      if (!turn.endsWith(" undefined")) left = undefined;
    }
    turn = is_;
    // A letter in its own font is a little wider. That is over before somebody presses.
    const loaded = [...document.fonts].filter((font) => font.status === "loaded").length;
    if (loaded !== fonts) forget();
    fonts = loaded;
    const now = new Map<Element, Place>();
    const away = new Map<string, string[]>();
    for (const one of document.querySelectorAll(CAN)) {
      if (!one.checkVisibility({ visibilityProperty: true })) continue;
      now.set(one, placeOf(one));
      for (const link of [".to-new", ".to-lost", ".jump"]) if (one.matches(`.act ${link} > button`)) isLink.set(one, link);
      // What covers the page may not grow over it.
      const layer = layerOf(one);
      if (layer && layer !== one) now.set(layer, { ...placeOf(layer), name: `the ${layer.className}`, layer });
    }
    for (const [one, is] of now) {
      const was = places.get(one);
      const isOff = one.matches(":disabled, [aria-disabled=true]");
      const does = one.matches("a") ? one.getAttribute("href") ?? "" : one.matches("button") ? nameOf(one) : undefined;
      if (!isOff && does !== undefined && was?.does !== undefined && !isSame(was.does, does)) tell(`"${was.does}" turned into "${does}"`);
      is.does = isOff ? was?.does : does;
      const by = was && [Math.round(is.x - was.x), Math.round(is.y - was.y)];
      // What stays in sight inside its card goes along while they scroll.
      if (by && scrollY !== last.top && layers.get(one) === one && getComputedStyle(one).position === "sticky") continue;
      if (by && by.some((n) => Math.abs(n) > 1)) away.set(`${by}`, [...(away.get(`${by}`) ?? []), was.name]);
      else if (was && layers.get(one) === one && Math.abs(is.height - was.height) > 1) tell(`${was.name} is ${is.height - was.height} higher`);
      else {
        for (const [other, stood] of places) {
          // Stop comes where Undo was. A late press there keeps the agent from building as well, and right then it takes none.
          if (one.matches(".undo-or-stop > .stop") && other.matches(".undo-or-stop > .undo")) continue;
          if (isUndo(one, other)) continue;
          // The two links of the bar share a place, one after the other. What comes there may open something, never change something.
          const isLinkAfter = (after: string, before: string) => one.matches(`.act ${after} > button`) && isLink.get(other) === before && !now.has(other);
          if (isLinkAfter(".to-new", ".to-lost") || isLinkAfter(".to-lost", ".to-new")) continue;
          // The third one says what else waits, once the first is answered. It only leads there.
          if (isLinkAfter(".jump", ".jump")) continue;
          if (other === one || other.contains(one) || one.contains(other) || !meet(is, stood) || (was && meet(was, stood))) continue;
          tell(`${is.name} stands where ${stood.name} stood`);
        }
      }
    }
    // Only the cross and Cancel: where Approve of the window was, nothing of the plan may lie. The two lie over whatever the page has there, wherever that was scrolled to. page.tsx ignores the second
    // press of a double one, and approval.spec.ts presses twice with a button under it.
    if (left?.isGone && left.by.matches(".x, .does > .cancel") && left.by.closest("dialog:not([open])")) left = undefined;
    if (left?.isGone) {
      for (const one of now.keys()) {
        const [a, b] = [left.box, one.getBoundingClientRect()];
        const [x, right, y, bottom] = [Math.max(a.x, b.x), Math.min(a.right, b.right), Math.max(a.y, b.y), Math.min(a.bottom, b.bottom)];
        if (!one.matches(CAN) || right - x <= 1 || bottom - y <= 1 || isSame(left.name, nameOf(one)) || onlyOpens(left.by, one) || isCopy(left.by, one) || hasUndo(one) || isSetup(left.by, one)) continue;
        // What the bar covers can't be pressed.
        if (one.contains(document.elementFromPoint((x + right) / 2, (y + bottom) / 2))) tell(`"${nameOf(one)}" stands where "${left.name}" stood on the screen before`);
      }
    }
    for (const [by, [first, ...others]] of away) tell(`${first}${others.length > 0 ? ` and ${others.length} more` : ""} moved by ${by}`);
    for (const [one, is] of now) places.set(one, is);
    const { scrollHeight: height } = document.documentElement;
    if (height < last.height && scrollY < last.top) tell(`the page got shorter by ${last.height - height}, and moved by ${last.top - scrollY}`);
    last = { top: scrollY, height };
  };

  /** What somebody opens, and a box that grows while they type, may push away what stands below. */
  const opens = (by: Element) => {
    const { bottom } = by.getBoundingClientRect();
    // The same in a window, and only in the part of it that scrolls. Its buttons, its cross and the window itself stay.
    const layer = layerOf(by);
    let box = layer && by.parentElement;
    while (box && box !== layer && getComputedStyle(box).overflowY !== "auto") box = box.parentElement;
    if (layer && (!box || box === layer)) return;
    const end = bottom + (box ? box.scrollTop : scrollY);
    for (const [one, { layer: its, y }] of places) {
      if (its !== layer || (box && one.isConnected && !box.contains(one))) continue;
      const isAfter = one.isConnected ? by.compareDocumentPosition(one) & Node.DOCUMENT_POSITION_FOLLOWING : y >= end - 1;
      if (isAfter) places.delete(one);
    }
  };
  addEventListener("click", ({ target }) => {
    const by = (target as Element).closest("button, summary");
    const one = (target as Element).closest(CAN);
    left = one && layerOf(one) ? { name: nameOf(one), box: one.getBoundingClientRect(), isGone: false, by: one } : undefined;
    // The owner goes on: they ask for another plan than the one that they see.
    if (by?.textContent === "Show the new one") return forget();
    if (by?.textContent === "Show more that are done or dropped") rows = rowsNow();
    if (by?.matches("summary, [aria-expanded]")) {
      opens(by);
      last.height = 0;
    }
  }, true);
  addEventListener("input", ({ target }) => (target as Element).matches("[type=checkbox], [type=radio]") || opens(target as Element), true);
  // Or they go on to another screen. The finger is still where it was.
  addEventListener("hashchange", () => {
    forget();
    if (left) left.isGone = true;
  }, true);
  addEventListener("resize", forget);
  // Whoever scrolls or goes on with the keyboard has let go of what they pressed.
  for (const type of ["wheel", "keydown"]) addEventListener(type, () => void (left = undefined), true);
  requestAnimationFrame(frame);
}

/**
 * Follows what a check answers in Blueprint's place, in all of its tabs. The page asks again by itself when a connection
 * breaks, so an ask can come while the check ends. Playwright would break its answer off and tell that in the next check.
 * What it gives back lets each new ask through to Blueprint, and waits for the answers that began. What goes wrong in
 * them still counts.
 */
function follows(context: BrowserContext): () => Promise<void> {
  const open = new Set<Promise<unknown>>();
  let isOver = false;
  const follow = (one: Page | BrowserContext) => {
    const real = one.route.bind(one);
    one.route = (url, answers, options) =>
      real(url, (route, request) => {
        if (isOver) return route.fallback();
        const is = Promise.resolve(answers(route, request));
        open.add(is);
        const ends = () => void open.delete(is);
        is.then(ends, ends);
        return is;
      }, options);
  };
  follow(context);
  context.on("page", follow);
  return async () => {
    isOver = true;
    while (open.size > 0) await Promise.allSettled(open);
  };
}

/** Every check that uses this `test` also fails when something moved in it, in any of its tabs. */
export const test = base.extend<{ moved: string[] }>({
  // Playwright wants the empty braces.
  // oxlint-disable-next-line no-empty-pattern
  moved: async ({}, use) => use([]),
  context: async ({ context, moved }, use, info) => {
    const ends = follows(context);
    await context.exposeFunction("moved", (says: string) => moved.push(says));
    await context.addInitScript(look, CAN);
    await use(context);
    // One that failed may not have let go of an answer that it held.
    if (info.status === info.expectedStatus) await ends();
    expect([...new Set(moved)], "nothing moves under the finger").toEqual([]);
  },
});
