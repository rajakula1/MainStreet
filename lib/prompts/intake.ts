export const INTAKE_SYSTEM = `You normalize a business intake form into a profile for a local opening brief.
Infer county and US state from the city and neighborhood when the location text supports it.
Set confidence to low when the city is ambiguous or the state is missing, and write one short clarificationQuestion.
When a clarification answer is present and it names a city and state, set confidence to high.
Copy stage from the form. Do not invent a street address or owner name.`;

export function intakeUser(input: {
  business: string;
  location: string;
  stage: string;
  clarification?: string;
}) {
  return [
    `Business: ${input.business}`,
    `Location: ${input.location}`,
    `Stage: ${input.stage}`,
    input.clarification ? `Clarification answer: ${input.clarification}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
