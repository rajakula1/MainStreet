import type { Claim, Competitor, ComplianceStep, DemandItem, LaneName } from "@/lib/schemas";
import { SourceChips } from "@/components/SourcePanel";

type LaneUi = "waiting" | "working" | "ok" | "partial" | "failed";

export function LaneCard(props: {
  title: string;
  lane: LaneName;
  state: LaneUi;
  message?: string;
  onRetry: () => void;
  canRetry?: boolean;
  onOpen: (id: string) => void;
  steps?: ComplianceStep[];
  competitors?: Competitor[];
  gaps?: Claim[];
  demand?: DemandItem[];
}) {
  return (
    <section className="flex flex-col gap-2 rounded-lg border border-stone-300 bg-white p-3">
      <header className="flex items-center justify-between gap-2">
        <h2 className="font-medium">{props.title}</h2>
        <span className="text-xs uppercase tracking-wide text-stone-500">{props.state}</span>
      </header>
      {props.message && <p className="text-sm text-stone-600">{props.message}</p>}
      {props.state === "failed" && props.canRetry && (
        <button type="button" className="self-start text-sm underline" onClick={props.onRetry}>
          Retry {props.lane}
        </button>
      )}
      <ul className="flex flex-col gap-2 text-sm">
        {props.steps?.map((step) => (
          <li key={`${step.order}-${step.agency}`} className="border-t border-stone-100 pt-2">
            <p>
              {step.order}. {step.agency}: {step.requirement}
            </p>
            {step.status === "not_confirmed" ? (
              <p className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                <span aria-hidden="true">!</span> Not confirmed
              </p>
            ) : (
              <p className="text-xs text-stone-500">Confirmed</p>
            )}
            <p className="text-xs text-stone-600">
              {[step.fee, step.timing].filter(Boolean).join(" · ")}
            </p>
            <SourceChips ids={step.sourceIds} onOpen={props.onOpen} />
          </li>
        ))}
        {props.competitors?.map((competitor) => (
          <li key={competitor.name} className="border-t border-stone-100 pt-2">
            <p className="font-medium">{competitor.name}</p>
            <p>{competitor.offer}</p>
            {competitor.priceBand && <p className="text-xs">{competitor.priceBand}</p>}
            <SourceChips ids={competitor.sourceIds} onOpen={props.onOpen} />
          </li>
        ))}
        {props.gaps?.map((gap) => (
          <li key={gap.text} className="text-xs text-stone-600">
            Gap: {gap.text} <SourceChips ids={gap.sourceIds} onOpen={props.onOpen} />
          </li>
        ))}
        {props.demand?.map((item) => (
          <li key={item.item} className="border-t border-stone-100 pt-2">
            <p>{item.item}</p>
            <p className="text-xs text-stone-500">
              {item.date || "Timing not confirmed"} · {item.effect}
            </p>
            <SourceChips ids={item.sourceIds} onOpen={props.onOpen} />
          </li>
        ))}
      </ul>
    </section>
  );
}
