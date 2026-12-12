import type { Brief } from "@/lib/schemas";
import { SourceChips } from "@/components/SourcePanel";

export function ActionPlan(props: { brief: Brief; onOpen: (id: string) => void }) {
  return (
    <section className="rounded-lg border border-stone-300 bg-white p-4">
      <h2 className="text-lg font-medium">{props.brief.headline || "Action plan"}</h2>
      {props.brief.summarySkipped && (
        <p className="mt-2 text-sm text-amber-900">Lane results are shown without a synthesized summary.</p>
      )}
      <p className="mt-2 text-sm">
        {props.brief.gap.text}{" "}
        <SourceChips ids={props.brief.gap.sourceIds} onOpen={props.onOpen} />
      </p>
      <ol className="mt-3 flex list-decimal flex-col gap-2 pl-5 text-sm">
        {props.brief.actions.map((action) => (
          <li key={action.action}>
            <span className={action.action.startsWith("Partially supported") ? "text-amber-900" : ""}>
              {action.action}
            </span>
            <span className="block text-stone-600">Because: {action.because}</span>
            <SourceChips ids={action.sourceIds} onOpen={props.onOpen} />
          </li>
        ))}
      </ol>
    </section>
  );
}
