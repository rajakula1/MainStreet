import type { Source } from "@/lib/schemas";

const LABELS: Record<Source["domainType"], string> = {
  official: "Official",
  news: "News",
  business: "Business",
  other: "Other",
};

export function SourceChips(props: { ids: string[]; onOpen: (id: string) => void }) {
  if (props.ids.length === 0) return null;
  return (
    <span className="inline-flex flex-wrap gap-1">
      {props.ids.map((id) => (
        <button
          key={id}
          type="button"
          className="rounded bg-stone-200 px-1.5 py-0.5 font-mono text-xs"
          onClick={() => props.onOpen(id)}
        >
          {id}
        </button>
      ))}
    </span>
  );
}

export function SourcePanel(props: {
  sources: Source[];
  activeId: string | null;
  onOpen: (id: string) => void;
}) {
  return (
    <aside className="h-fit rounded-lg border border-stone-300 bg-white p-3 lg:sticky lg:top-4">
      <h2 className="font-medium">Sources</h2>
      {props.sources.length === 0 ? (
        <p className="mt-2 text-sm text-stone-500">Sources show up here as the lanes finish.</p>
      ) : (
        <ul className="mt-2 flex max-h-[70vh] flex-col gap-3 overflow-y-auto">
          {props.sources.map((source) => (
            <li
              key={source.id}
              id={`source-${source.id}`}
              className={
                props.activeId === source.id
                  ? "rounded-md bg-amber-100 p-2 text-sm"
                  : "rounded-md p-2 text-sm"
              }
            >
              <button type="button" className="text-left" onClick={() => props.onOpen(source.id)}>
                <span className="font-mono text-xs">{source.id}</span>
                <span className="ml-2 rounded bg-stone-200 px-1.5 py-0.5 text-xs">
                  {LABELS[source.domainType]}
                </span>
                <span className="mt-1 block font-medium">{source.title}</span>
              </button>
              <a className="break-all text-xs underline" href={source.url} target="_blank" rel="noreferrer">
                {source.host}
              </a>
              <p className="text-xs text-stone-500">
                Retrieved {new Date(source.retrievedAt).toLocaleString()}
              </p>
            </li>
          ))}
        </ul>
      )}
    </aside>
  );
}
