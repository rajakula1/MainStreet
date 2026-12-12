import { profileSchema } from "../schemas";
import type { Profile } from "../schemas";
import { INTAKE_SYSTEM, intakeUser } from "../prompts/intake";
import type { Deps } from "./deps";

export async function normalizeIntake(
  input: { business: string; location: string; stage: "opening" | "existing"; clarification?: string },
  complete: Deps["complete"],
): Promise<Profile> {
  const profile = await complete({
    toolName: "emit_profile",
    schema: profileSchema,
    system: INTAKE_SYSTEM,
    user: intakeUser(input),
    maxTokens: 800,
  });
  return {
    ...profile,
    stage: input.stage,
    businessDescription: profile.businessDescription || input.business,
  };
}
