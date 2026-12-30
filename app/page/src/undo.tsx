// The Undo of a press, for five seconds. It stands beside the button and never where that is, so that the second press of a double one
// takes nothing back, and one on Undo that comes twice sends nothing anew. What lies there before and after it only opens something.
import { useEffect, useState } from "react";
import { useHere } from "./here.tsx";
import { isWaiting, type Said, takeBack } from "./said.ts";
import { Press } from "./shell.tsx";
import { t } from "./texts.ts";

/** How many seconds are left until then. */
export function useLeft(ends: number | undefined): number {
  const [left, setLeft] = useState(5);
  useEffect(() => {
    if (ends === undefined) return;
    const look = () => setLeft(Math.min(5, Math.max(1, Math.ceil((ends - Date.now()) / 1000))));
    look();
    const every = setInterval(look, 200);
    return () => clearInterval(every);
  }, [ends]);
  return left;
}
type Fits = (one: Said) => boolean;
/** What they can still take back here. */
export const useWaits = (fits: Fits): Said | undefined => useHere().said.find((one) => isWaiting(one) && fits(one));
export function Undo({ fits }: { fits: Fits }) {
  const { at } = useHere();
  const one = useWaits(fits);
  const left = useLeft(one?.turn);
  // The number stands in no text of the button, so that it isn't read out each second.
  return <Press className="ghost undo-one" isAway={!one} onClick={() => one && takeBack(at, one)}>{t("undo")} <small aria-hidden="true" data-left={t("secondsShort", { n: left })} /></Press>;
}
