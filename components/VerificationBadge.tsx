"use client";

import { useState } from "react";
import type { Brief } from "@/lib/schemas";

export function VerificationBadge(props: { verification: Brief["verification"] }) {
  const [open, setOpen] = useState(false);
  const { confirmed, unconfirmed, removed, conflicts } = props.verification;
  return (
    <div className="rounded-md border border-stone-300 bg-stone-50 px-3 py-2 text-sm">
      <button type="button" className="font-medium" onClick={() => setOpen((value) => !value)}>
        Checked {confirmed} confirmed, {unconfirmed} unconfirmed, {removed} removed
      </button>
      {open && (
        <ul className="mt-2 list-disc pl-5 text-stone-700">
          {conflicts.length === 0 ? <li>No cross-source conflicts recorded.</li> : null}
          {conflicts.map((conflict) => (
            <li key={conflict}>{conflict}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
