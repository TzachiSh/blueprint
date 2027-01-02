// What opens: one popup in the middle of the screen, with one subject at a time. A press on a row turns to its page, in the same popup.
// Which page is open stands in the address, so Back goes one step back, and from the first page it closes. Whatever can be pressed on
// a page stands at its top or its bottom, and never where a row of the page before stood: a late second press meets only text.
import { type MouseEvent, type ReactNode, type RefObject, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Trouble } from "./broke.tsx";
import { link, Shares, Told, type Wrong } from "./here.tsx";
import { Press } from "./shell.tsx";
import { t } from "./texts.ts";

/** What one can do on a page. With `opens` it opens in the page, at its end, until they leave the page. */
export type Does = { name: ReactNode; is?: string; isOff?: boolean; isAway?: boolean; isPressed?: boolean; onClick?: () => void; opens?: ReactNode; /** What they typed there and didn't send. */ typed?: string | undefined; /** The Undo of what stands beside it, in the place of this one while it is there. It only `opens` something. */ undo?: { is: ReactNode; isThere: boolean } | undefined };
export type Page = {
  id: string;
  /** The page with the row that leads here. */
  up?: string;
  /** It has a size of its own: it is much longer than the page that leads here, which would stand there half empty. */
  isApart?: boolean;
  title: ReactNode;
  body: ReactNode;
  /** A sentence at the bottom, above what one can do. */
  note?: ReactNode;
  /** The first button, when it is more than one of `does`. */
  first?: ReactNode;
  /** It asks for a yes. Its buttons stand above the one that opened it, and only they, the cross, Escape and Back close it. */
  isSure?: boolean;
  /** What stands in `.both`, in a few words. They are in sight beside More for as long as that part is further down. */
  ahead?: string;
  does?: Does[];
};

/** How many of the open pages have a step of their own in the history. An address that somebody opened has none. */
const steps = (): number => (history.state as { steps?: number } | null)?.steps ?? 0;
const here = (): string[] => location.hash.replace(/^#\/?/, "").split("/").map(decodeURIComponent);
/** Opens these pages, one in the other. */
export function open(...ids: string[]): void {
  for (const id of ids) {
    const now = steps();
    location.hash = link(...here(), id);
    history.replaceState({ steps: now + 1 }, "");
  }
}
/** The browser goes back a little later. Until then another press would go a step too far, out of the plan. */
let goes = false;
addEventListener("popstate", () => void (goes = false));
export function back(n: number): void {
  if (goes) return;
  goes = true;
  if (steps() >= n) history.go(-n);
  else location.replace(link(...here().slice(0, -n)));
}

/**
 * For a moment no press counts on what came or moved on the page itself: another one stood under the finger. Called before it moves.
 * What stays where it was takes each press.
 */
const PRESSES = "button, a, label, input";
/** How long a second press of a quick double one can take, in ms. */
const MOMENT = 700;
let rests = 0;
let still = new Set<Element>();
export const rest = () => {
  rests = performance.now() + MOMENT;
  const stood = [...document.querySelectorAll(`.approval :is(${PRESSES})`)].map((one) => [one, one.getBoundingClientRect()] as const);
  still = new Set();
  // Before the change is painted. When they scroll later, that moves nothing.
  requestAnimationFrame(() => {
    still = new Set(stood.filter(([one, was]) => {
      const is = one.getBoundingClientRect();
      return one.isConnected && Math.abs(was.x - is.x) <= 1 && Math.abs(was.y - is.y) <= 1;
    }).map(([one]) => one));
  });
};
/**
 * Whether a button came only now to where another one was. It is off for that moment, so that they see it. `isFirst`: also when it is
 * there from the start.
 */
export function useCame(is: boolean, isFirst = false): boolean {
  const [came, setCame] = useState(is && isFirst);
  const [was, setWas] = useState(is);
  if (was !== is) {
    setWas(is);
    setCame(is);
  }
  useEffect(() => {
    if (!came) return;
    const soon = setTimeout(() => setCame(false), 700);
    return () => clearTimeout(soon);
  }, [came]);
  return came;
}
/** The last press that counted, and the window that it was in. */
let last: { dialog: HTMLDialogElement | null; x: number; y: number; at: number } | undefined;
/**
 * Whether it is the second press of a double one that closed a window: in the same moment and at the same place, whatever lies there
 * now. It goes by when the two were pressed, so a busy computer changes nothing. Further away than the smallest button is wide, a press
 * counts at once. The keyboard has no place, and its clicks have no `detail`.
 */
const isAfterClose = (e: globalThis.MouseEvent) =>
  !!last?.dialog && !last.dialog.open && e.detail > 0 && e.timeStamp - last.at < MOMENT && Math.hypot(e.clientX - last.x, e.clientY - last.y) < 44;
// Or a field that lies there would take the focus.
addEventListener("mousedown", (e) => isAfterClose(e) && e.preventDefault(), true);
addEventListener("click", (e) => {
  const one = e.target as Element;
  const hasMoved = performance.now() < rests && !!one.closest(".approval") && !still.has(one.closest(PRESSES) ?? one);
  if (hasMoved || isAfterClose(e)) {
    e.preventDefault();
    e.stopPropagation();
  } else last = e.detail > 0 ? { dialog: one.closest("dialog"), x: e.clientX, y: e.clientY, at: e.timeStamp } : undefined;
}, true);

export const WARNS = "M12 3.4 21.6 20H2.4ZM12 9.6v4.6M12 17v.1";
export const CROSS = "M6 6l12 12M18 6L6 18";
export const Danger = () => <span className="mark danger"><Icon d={WARNS} />{t("danger")}</span>;

let isDown = false;
for (const [type, is] of [["pointerdown", true], ["pointerup", false], ["pointercancel", false]] as const) addEventListener(type, () => void (isDown = is), true);
/** Does it as soon as nothing is pressed and the keyboard isn't in `box`, unless `isFree` says that it may be there. */
export function onceCalm(box: string, does: () => void, isFree = () => false): () => void {
  const tries = () => !isDown && (isFree() || !document.querySelector(`${box} :focus-visible`)) && does();
  tries();
  const ends = new AbortController();
  // A click comes after the end of its press.
  for (const type of ["pointerup", "pointercancel", "focusout", "keyup"]) addEventListener(type, () => setTimeout(() => !ends.signal.aborted && tries()), { signal: ends.signal });
  return () => ends.abort();
}
/**
 * A link that comes over the page, where something else could be pressed a moment before. It doesn't come during a press, and is off
 * for a third of a second after it came. `isKnown`: it stands there from the start. When it goes and comes again it is the same one.
 */
export function Comes({ isThere = true, isKnown, isAway = false, onClick, children }: { isThere?: boolean; isKnown: boolean; isAway?: boolean; onClick: () => void; children: ReactNode }) {
  const comes = () => (isDown ? "waits" : "came");
  const [is, setIs] = useState<"gone" | "waits" | "came" | "on">(() => (!isThere ? "gone" : isKnown ? "on" : comes()));
  const [was, setWas] = useState(isThere);
  if (was !== isThere) {
    setWas(isThere);
    setIs(isThere ? comes() : "gone");
  }
  useEffect(() => {
    if (is === "on" || is === "gone") return;
    if (is === "came") {
      const soon = setTimeout(() => setIs("on"), 333);
      return () => clearTimeout(soon);
    }
    const come = () => setTimeout(() => setIs((now) => (now === "waits" ? "came" : now)));
    const ends = new AbortController();
    for (const type of ["pointerup", "pointercancel"]) addEventListener(type, come, { signal: ends.signal });
    return () => ends.abort();
  }, [is]);
  return <Press className="link" hidden={is === "gone" || is === "waits"} isAway={isAway} isOff={is !== "on"} onClick={onClick}>{children}</Press>;
}

/** Leads to a page. */
export function Row({ to, children, className }: { to: string; children: ReactNode; className?: string | undefined }) {
  return (
    <Press className={className ? `to-page ${className}` : "to-page"} data-to={to} onClick={() => open(to)}>
      <span>{children}</span>
      <Go />
    </Press>
  );
}

export const Icon = ({ d, className = "i" }: { d: string; className?: string }) => (
  <svg className={className} viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>
);
/** Opens what stands below it, in place. */
export function Unfold({ head, children, className = "unfold", isAtFirst = false }: { /** Or what it says when it is open, and when it isn't. */ head: ReactNode | ((isOpen: boolean) => ReactNode); children: ReactNode; className?: string; isAtFirst?: boolean }) {
  const [isOpen, setOpen] = useState(isAtFirst);
  return (
    <>
      <Press className={className} aria-expanded={isOpen} onClick={() => setOpen(!isOpen)}><span>{typeof head === "function" ? head(isOpen) : head}</span><Icon className="i on" d={isOpen ? "M5 15l7-7 7 7" : "M5 9l7 7 7-7"} /></Press>
      {isOpen && children}
    </>
  );
}
export const Go = () => <Icon className="i on" d="M9 5l7 7-7 7" />;

/** With very large letters the whole page scrolls. */
const scroller = (box: HTMLElement) => (box.closest(".tight") ? (box.parentElement ?? box) : box);
/** Says on the window whether its page goes on below, and whether what `ahead` names is down there. style.css shows More by that. */
function look(dialog: HTMLElement) {
  const box = dialog.querySelector<HTMLElement>(":scope > .page:not([hidden]) > .in");
  if (!box) return;
  const { scrollTop, clientHeight, scrollHeight } = scroller(box);
  const isBelow = scrollTop + clientHeight < scrollHeight - 8;
  const last = [...box.querySelectorAll(".both .unfold")].at(-1);
  const end = Math.min(...[...(box.parentElement?.querySelectorAll(".goes-on > *") ?? [])].map((one) => one.getBoundingClientRect().top));
  dialog.classList.toggle("below", isBelow);
  dialog.classList.toggle("ahead", isBelow && !!last && last.getBoundingClientRect().bottom > end + 1);
}

const titleOf = (id: string) => `title-${id.replace(/\W/g, "-")}`;

/** `path`: the pages that are open, the one on the screen last. All pages are there from the start, so what somebody typed on one stays. */
export function Pop({ pages, path, told }: { pages: Page[]; path: string[]; told?: Wrong | undefined }) {
  const now = pages.find(({ id }) => id === path.at(-1));
  const [root] = path;
  const box = useRef<HTMLDialogElement>(null);
  const from = useRef<string[]>([]);
  // Its size goes by its letters, so they are loaded before a press opens it. Whoever opens its address comes before them, so then it
  // opens with them.
  const [hasLetters, setHasLetters] = useState(!now);
  useEffect(() => {
    const dialog = box.current;
    if (!dialog) return;
    const families = new Set([...dialog.querySelectorAll("*")].map((one) => getComputedStyle(one).fontFamily));
    // For a space Chromium loads every file of a font, also those for letters that aren't there. They would take all its connections.
    const letters = dialog.textContent?.replace(/\s/g, "") ?? "";
    void Promise.allSettled([...families].map((one) => document.fonts.load(`1em ${one}`, letters))).then(() => setHasLetters(true));
  }, []);
  const isOpen = !!now && hasLetters;
  const at = now?.id;
  const isIn = (page: Page | undefined): boolean => !!page && (page.id === root || isIn(pages.find(({ id }) => id === page.up)));
  const hasButtons = !now?.isApart && pages.some((page) => isIn(page) && !page.isApart && (!!page.first || !!page.does?.length));
  const mine = now?.isApart ? now.id : pages.filter((page) => isIn(page) && !page.isApart).map(({ id }) => id).join("\n");

  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog || !isOpen) return;
    dialog.showModal();
    return () => dialog.close();
  }, [isOpen]);
  // As high as its highest page, and the bottom of each as high as the highest one. So nothing jumps between them, and no row
  // stands where another page has its buttons.
  useLayoutEffect(() => {
    const dialog = box.current;
    if (!dialog || !isOpen) return;
    const size = () => {
      const all = [...dialog.querySelectorAll<HTMLElement>(":scope > .page")];
      const were = all.map((one) => ({ hidden: one.hidden, top: one.querySelector(".in")?.scrollTop ?? 0 }));
      const of = all.filter((one) => mine.split("\n").includes(one.dataset.page ?? ""));
      const each = (look: (one: HTMLElement) => number) => of.map((one) => {
        for (const other of all) other.hidden = other !== one;
        return look(one);
      });
      dialog.classList.remove("tight");
      const opener = pages.find(({ id }) => id === root)?.isSure && document.querySelector(".act .yes");
      dialog.classList.toggle("sure", !!opener);
      if (opener) dialog.style.setProperty("--clear", `${Math.max(0, innerHeight - opener.getBoundingClientRect().top)}px`);
      dialog.style.height = "";
      dialog.style.setProperty("--foot", "0px");
      dialog.style.setProperty("--foot", `${Math.max(...each((one) => one.querySelector<HTMLElement>("footer")?.offsetHeight ?? 0))}px`);
      dialog.style.setProperty("--room", `${Math.max(...each((one) => {
        const [foot, does] = [one.querySelector("footer"), one.querySelector("footer > .does")];
        return foot && does ? foot.getBoundingClientRect().bottom - does.getBoundingClientRect().top : 0;
      }))}px`);
      if (!opener) dialog.style.height = `${Math.max(...each(() => dialog.offsetHeight))}px`;
      // With very large letters the heading and the buttons leave no room, so all of it scrolls.
      const room = Math.min(...each((one) => {
        const inside = one.querySelector(".in");
        return inside && inside.scrollHeight > inside.clientHeight + 1 ? inside.clientHeight : Infinity;
      }));
      dialog.classList.toggle("tight", room < 130);
      for (const [n, one] of all.entries()) {
        one.hidden = were[n]?.hidden ?? true;
        one.querySelector(".in")?.scrollTo(0, were[n]?.top ?? 0);
      }
      look(dialog);
    };
    size();
    addEventListener("resize", size);
    void document.fonts.ready.then(size);
    const looks = () => look(dialog);
    // What opens in place changes only itself.
    const opens = new MutationObserver(looks);
    opens.observe(dialog, { childList: true, characterData: true, subtree: true, attributeFilter: ["open"] });
    dialog.addEventListener("scroll", looks, { capture: true, passive: true });
    document.fonts.addEventListener("loadingdone", looks);
    return () => {
      removeEventListener("resize", size);
      opens.disconnect();
      dialog.removeEventListener("scroll", looks, { capture: true });
      document.fonts.removeEventListener("loadingdone", looks);
    };
  }, [isOpen, mine]);
  // To the heading of what opened, and back to the row that was pressed.
  const tops = useRef<Record<string, number>>({});
  useLayoutEffect(() => {
    const dialog = box.current;
    const old = from.current;
    from.current = path;
    if (!dialog || !at || !isOpen) return;
    const page = dialog.querySelector(`:scope > .page[data-page="${CSS.escape(at)}"]`);
    const left = old.length > path.length ? old[path.length] : undefined;
    page?.querySelector(".in")?.scrollTo(0, left ? (tops.current[at] ?? 0) : 0);
    const row = left && page?.querySelector<HTMLElement>(`[data-to="${CSS.escape(left)}"]`);
    if (!left) page?.querySelector(".unsent")?.scrollIntoView({ block: "end" });
    (row || page?.querySelector<HTMLElement>("h2"))?.focus({ preventScroll: true });
    // oxlint-disable-next-line react/exhaustive-deps
  }, [at, isOpen]);
  // In the step that changed the window, or a row would stand free for a frame before More lies over it.
  useLayoutEffect(() => void (box.current && isOpen && look(box.current)));
  // Beside it: only when the press began there too, so that marking a text never closes it.
  const began = useRef(false);
  const isBeside = (e: MouseEvent) => {
    const { left, right, top, bottom } = e.currentTarget.getBoundingClientRect();
    return e.target === e.currentTarget && (e.clientX < left || e.clientX > right || e.clientY < top || e.clientY > bottom);
  };
  const close = () => back(path.length);
  return (
    <dialog
      ref={box}
      className="pop"
      aria-labelledby={at && titleOf(at)}
      onCancel={(e) => {
        // React tells it of a window inside this one too.
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => void (began.current = isBeside(e))}
      onClick={(e) => began.current && isBeside(e) && !now?.isSure && close()}
    >
      {pages.map((page) => (
        <OnePage key={page.id} page={page} told={page === now ? told : undefined} isNow={page === now} isTurned={path.length > 1} hasButtons={hasButtons} keeps={(top) => void (tops.current[page.id] = top)} />
      ))}
      <Press className="x" aria-label={t("close")} onClick={close}><Icon d="M6 6l12 12M18 6L6 18" /></Press>
    </dialog>
  );
}

function OnePage({ page: { id, title, body, note, first, does = [], isSure, ahead }, told, isNow, isTurned, hasButtons, keeps }: { page: Page; /** What went wrong with a press. */ told: Wrong | undefined; isNow: boolean; isTurned: boolean; /** Some page of this window has. */ hasButtons: boolean; keeps: (top: number) => void }) {
  // What opens stands below what is open already, so nothing moves.
  const [opened, setOpened] = useState<number[]>([]);
  // What wasn't sent when they came is the one thing to do here, in the left half: "Show it" in the bar lies under the right one.
  const typed = does.findIndex((one) => one.typed);
  const [came, setCame] = useState({ isNow, unsent: typed });
  // Whoever comes back finds the page as it was at first. Otherwise a field, and what sends it, stood where they pressed the row.
  if (came.isNow !== isNow) {
    setCame({ isNow, unsent: typed });
    if (!isNow) setOpened([]);
  }
  const unsent = isNow ? came.unsent : typed;
  const words = does.find(({ typed }, n) => typed && !opened.includes(n))?.typed;
  const inside = useRef<HTMLDivElement>(null);
  const last = opened.at(-1);
  const before = useRef(last);
  useLayoutEffect(() => {
    if (last === before.current) return;
    before.current = last;
    if (last === undefined) return;
    const one = inside.current?.lastElementChild;
    one?.scrollIntoView({ block: "nearest" });
    one?.querySelector<HTMLElement>("textarea, button")?.focus({ preventScroll: true });
  }, [last]);
  // Over the end of the text of the window of Approve, so nothing moves. Once it was there the text keeps the room to scroll out from under it.
  const over = isSure ? (told ? <Trouble is={told} /> : note && <p>{note}</p>) : undefined;
  const [hadOver, setHadOver] = useState(false);
  if (hadOver !== (isNow && (hadOver || !!over))) setHadOver(!hadOver);
  const isBare = (!note || !!isSure) && !first && does.length === 0;
  return (
    <section className="page" data-page={id} hidden={!isNow}>
      <header className={isTurned ? "turned" : undefined}>
        <h2 id={titleOf(id)} tabIndex={-1} dir="auto">{title}</h2>
      </header>
      <div className={hadOver ? "in had-over" : "in"} ref={inside} onScroll={(e) => isNow && keeps(e.currentTarget.scrollTop)}>
        <Told value={isNow && !isSure ? told : undefined}>
        {body}
        {/* Only to read, and at the place where the field opens. */}
        {words && <div className="part unsent"><h3>{t("notSent")}</h3><p dir="auto" className="text">{words}</p></div>}
        {opened.map((n) => <div key={n} className="opened">{does[n]?.opens}</div>)}
        </Told>
      </div>
      {isSure && <div className="over-end" role="status">{over}</div>}
      {isSure && <More of={inside} ahead={ahead} />}
      <footer className={isBare ? "none" : undefined}>
        {!isSure && (
          <div className="note">
            {note && <div style={told ? { visibility: "hidden" } : undefined}>{note}</div>}
            {told && <Trouble is={told} scrolls />}
          </div>
        )}
        {isBare && hasButtons && <More of={inside} />}
        {(first || does.length > 0) && (
          <div className="does">
            {/* What stood under "Show it" may not be this one either. */}
            {first && <div className="first" style={unsent >= 0 ? { visibility: "hidden" } : undefined}>{first}</div>}
            {does.map((one, n) => (
              <Shares key={n} undo={one.undo}><Press
                className={`${one.is ?? "ghost"}${n === unsent ? " only" : ""}`}
                isAway={one.isAway || !!one.undo?.isThere || (unsent >= 0 && n !== unsent)}
                isOff={one.isOff || opened.includes(n)}
                aria-expanded={one.opens ? opened.includes(n) : undefined}
                aria-pressed={one.isPressed}
                onClick={() => (one.opens ? setOpened([...opened, n]) : one.onClick?.())}
              >
                {one.name}
              </Press></Shares>
            ))}
          </div>
        )}
      </footer>
      {/* After all that can be read, and placed at the top. */}
      {isTurned && <Press className="up" onClick={() => back(1)}><Icon d="M15 5l-7 7 7 7" />{t("back")}</Press>}
    </section>
  );
}

/** The way to what goes on below. It is there while the window is `below`. */
function More({ of, ahead }: { of: RefObject<HTMLDivElement | null>; ahead?: string | undefined }) {
  return (
    <div className="goes-on">
      {ahead && <p>{ahead}</p>}
      <Press className="link" onClick={() => of.current && scroller(of.current).scrollBy(0, scroller(of.current).clientHeight * 0.6)}>{t("more")}<Icon className="i on" d="M5 9l7 7 7-7" /></Press>
    </div>
  );
}
