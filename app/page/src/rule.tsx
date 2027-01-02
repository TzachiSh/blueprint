// A requirement in a list: its words, and whether it holds. Every list on the page draws them from here or, when it tells what changed, from its Change.
import type { ReactNode } from "react";
import { leftAs, standOf } from "./facts.ts";
import { type Line, useHere } from "./here.tsx";
import { CROSS, Icon } from "./pop.tsx";
import { t } from "./texts.ts";

/** The mark of a requirement that the plan ends, and whether it holds in the project today. */
export function Removed({ line, on }: { /** Its key. */ line: string; /** The place that isn't as they last saw it. */ on?: string | undefined }) {
  const isInForce = !!useHere().screen.today[line];
  return (
    <span className="removes">
      <span className="mark removed" data-on={on}><Icon d={CROSS} />{t("removed")}</span>
      {isInForce && <span className="quiet">{t("inForce")}</span>}
    </span>
  );
}
/** The mark of one that doesn't hold, where its words stand elsewhere. */
export const Stand = ({ line }: { line: Line }) => standOf({ now: line }) === "ends" && <Removed line={line.key} />;
/** Its words, crossed out when it doesn't hold, where its mark stands elsewhere. */
export const Says = ({ line }: { line: Line }): ReactNode => (standOf({ now: line }) === "ends" ? <s dir="auto" className="text">{line.says}</s> : <span dir="auto" className="text">{line.says}</span>);
/** Of a requirement that is only out of this plan. */
export const Out = ({ on }: { /** The place that isn't as they last saw it. */ on?: string | undefined }) => <span className="mark out" data-on={on}>{t("outOfPlan")}</span>;
/** The words of a place that isn't in the plan any more: crossed out when it is gone, and quiet when it is only out of this plan. */
export function Left({ on, counts, children }: { on: string; /** It isn't as they last saw it, and no other mark says so. */ counts?: boolean; children: string }) {
  const left = leftAs(useHere(), on);
  if (left === "gone") return <s dir="auto">{children}</s>;
  return <><span dir="auto" className={left === "out" ? "text left" : "text"}>{children}</span> {left === "out" ? <Out on={counts ? on : undefined} /> : <span className="quiet">{t("stays")}</span>}</>;
}
export const Rule = ({ line }: { line: Line }) => <><Stand line={line} /> <Says line={line} /></>;
