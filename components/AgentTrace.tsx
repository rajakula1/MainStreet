export function AgentTrace(props: { items: Array<{ id: string; message: string }> }) {
  return (
    <section aria-live="polite" className="max-h-36 overflow-y-auto rounded-md bg-stone-900 px-3 py-2 text-sm text-stone-100">
      <h2 className="mb-1 text-xs tracking-wide text-stone-400">Agent trace</h2>
      {props.items.length === 0 ? (
        <p className="text-stone-400">Waiting to start.</p>
      ) : (
        <ul>
          {props.items.map((item) => (
            <li key={item.id}>{item.message}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
