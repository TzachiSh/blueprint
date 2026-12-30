// A requirement in a list: its words, and whether it holds. Every list on the page draws them from here or, when it tells what changed, from its Change.
import type { ReactNode } from "react";
import { hasStayed, standOf } from "./facts.ts";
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
/** The words of a place that isn't in the plan any more: crossed out, unless it stays. */
export const Left = ({ on, children }: { on: string; children: string }) =>
  hasStayed(useHere(), on) ? <><span dir="auto" className="text">{children}</span> <span className="quiet">{t("stays")}</span></> : <s dir="auto">{children}</s>;
export const Rule = ({ line }: { line: Line }) => <><Stand line={line} /> <Says line={line} /></>;
