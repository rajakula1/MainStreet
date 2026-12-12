export function logEvent(
  event: Record<string, string | number | boolean | null | undefined>,
) {
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(event)) {
    if (value !== undefined) clean[key] = value;
  }
  console.log(JSON.stringify({ t: new Date().toISOString(), ...clean }));
}
