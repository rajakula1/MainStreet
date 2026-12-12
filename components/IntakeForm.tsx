import { DEMO_SCENARIOS } from "@/lib/config";

type Stage = "opening" | "existing";

export function IntakeForm(props: {
  business: string;
  location: string;
  stage: Stage;
  disabled: boolean;
  onChange: (next: { business: string; location: string; stage: Stage }) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="grid gap-3 rounded-lg border border-stone-300 bg-white p-4 md:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSubmit();
      }}
    >
      <label className="flex flex-col gap-1 text-sm md:col-span-1">
        Business
        <input
          className="rounded-md border border-stone-300 px-3 py-2"
          value={props.business}
          maxLength={300}
          required
          onChange={(event) =>
            props.onChange({
              business: event.target.value,
              location: props.location,
              stage: props.stage,
            })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-sm md:col-span-2">
        Location
        <input
          className="rounded-md border border-stone-300 px-3 py-2"
          value={props.location}
          maxLength={300}
          required
          onChange={(event) =>
            props.onChange({
              business: props.business,
              location: event.target.value,
              stage: props.stage,
            })
          }
        />
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Stage
        <select
          className="rounded-md border border-stone-300 bg-white px-3 py-2"
          value={props.stage}
          onChange={(event) =>
            props.onChange({
              business: props.business,
              location: props.location,
              stage: event.target.value as Stage,
            })
          }
        >
          <option value="opening">Opening</option>
          <option value="existing">Already open</option>
        </select>
      </label>
      <div className="flex flex-wrap items-center gap-2 md:col-span-4">
        {DEMO_SCENARIOS.map((scenario) => (
          <button
            key={scenario.id}
            type="button"
            className="rounded-full border border-stone-300 px-3 py-1 text-xs"
            onClick={() =>
              props.onChange({
                business: scenario.business,
                location: scenario.location,
                stage: scenario.stage,
              })
            }
          >
            {scenario.id}. {scenario.label}
          </button>
        ))}
        <button
          type="submit"
          disabled={props.disabled}
          className="ml-auto rounded-md bg-stone-900 px-4 py-2 text-sm text-stone-50 disabled:opacity-50"
        >
          {props.disabled ? "Working" : "Build brief"}
        </button>
      </div>
    </form>
  );
}
