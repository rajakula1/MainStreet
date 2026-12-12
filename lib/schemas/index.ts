import { z } from "zod";

export const domainTypeSchema = z.enum(["official", "news", "business", "other"]);
export type DomainType = z.infer<typeof domainTypeSchema>;

export const sourceSchema = z.object({
  id: z.string(),
  url: z.string(),
  title: z.string(),
  host: z.string(),
  domainType: domainTypeSchema,
  retrievedAt: z.string(),
  publishedDate: z.string().optional(),
  text: z.string(),
});
export type Source = z.infer<typeof sourceSchema>;

export const profileSchema = z.object({
  businessCategory: z.string().min(1),
  businessDescription: z.string().min(1),
  neighborhood: z.string().optional(),
  city: z.string().min(1),
  county: z.string().optional(),
  state: z.string().min(2),
  stage: z.enum(["opening", "existing"]),
  confidence: z.enum(["high", "low"]),
  clarificationQuestion: z.string().optional(),
});
export type Profile = z.infer<typeof profileSchema>;

export const claimSchema = z.object({
  text: z.string().min(1),
  sourceIds: z.array(z.string()).min(1),
});
export type Claim = z.infer<typeof claimSchema>;

export const complianceStepSchema = z.object({
  order: z.number().int(),
  agency: z.string().min(1),
  requirement: z.string().min(1),
  fee: z.string().optional(),
  timing: z.string().optional(),
  link: z.string().optional(),
  status: z.enum(["confirmed", "not_confirmed"]),
  sourceIds: z.array(z.string()).min(1),
});
export type ComplianceStep = z.infer<typeof complianceStepSchema>;

export const complianceOutputSchema = z.object({
  steps: z.array(complianceStepSchema),
});

export const competitorSchema = z.object({
  name: z.string().min(1),
  website: z.string().optional(),
  offer: z.string().min(1),
  priceBand: z.string().optional(),
  promotions: z.string().optional(),
  sourceIds: z.array(z.string()).min(1),
});
export type Competitor = z.infer<typeof competitorSchema>;

export const competitorOutputSchema = z.object({
  competitors: z.array(competitorSchema),
  gaps: z.array(claimSchema),
});

export const demandItemSchema = z.object({
  item: z.string().min(1),
  date: z.string().optional(),
  effect: z.enum(["positive", "negative", "unknown"]),
  sourceIds: z.array(z.string()).min(1),
});
export type DemandItem = z.infer<typeof demandItemSchema>;

export const demandOutputSchema = z.object({
  items: z.array(demandItemSchema),
});

export const actionSchema = z.object({
  action: z.string().min(1),
  because: z.string().min(1),
  sourceIds: z.array(z.string()).min(1),
});
export type Action = z.infer<typeof actionSchema>;

export const synthOutputSchema = z.object({
  headline: z.string().min(1),
  gap: claimSchema,
  actions: z.array(actionSchema).min(3).max(5),
});
export type SynthOutput = z.infer<typeof synthOutputSchema>;

export const verdictOutputSchema = z.object({
  verdicts: z.array(
    z.object({
      claimId: z.string(),
      verdict: z.enum(["supported", "partial", "unsupported"]),
      note: z.string().optional(),
    }),
  ),
  conflicts: z.array(z.string()),
});
export type VerdictOutput = z.infer<typeof verdictOutputSchema>;

export const askOutputSchema = z.object({
  answer: z.string().min(1),
  spokenText: z.string().min(1),
  sourceIds: z.array(z.string()),
  covered: z.boolean(),
});
export type AskOutput = z.infer<typeof askOutputSchema>;

export const laneNameSchema = z.enum(["compliance", "competitor", "demand"]);
export type LaneName = z.infer<typeof laneNameSchema>;
export type LaneStatus = "ok" | "partial" | "failed";

export const briefSchema = z.object({
  id: z.string(),
  generatedAt: z.string(),
  fromCache: z.boolean(),
  headline: z.string().optional(),
  profile: profileSchema,
  compliance: z.array(complianceStepSchema),
  complianceMessage: z.string().optional(),
  competitors: z.array(competitorSchema),
  observedGaps: z.array(claimSchema),
  competitorMessage: z.string().optional(),
  demand: z.array(demandItemSchema),
  demandMessage: z.string().optional(),
  gap: z.object({
    text: z.string(),
    sourceIds: z.array(z.string()),
  }),
  actions: z.array(
    z.object({
      action: z.string(),
      because: z.string(),
      sourceIds: z.array(z.string()),
    }),
  ),
  sources: z.array(sourceSchema),
  laneStatus: z.object({
    compliance: z.enum(["ok", "partial", "failed"]),
    competitor: z.enum(["ok", "partial", "failed"]),
    demand: z.enum(["ok", "partial", "failed"]),
  }),
  verification: z.object({
    confirmed: z.number(),
    unconfirmed: z.number(),
    removed: z.number(),
    conflicts: z.array(z.string()),
  }),
  summarySkipped: z.boolean().optional(),
});
export type Brief = z.infer<typeof briefSchema>;

export const briefRequestSchema = z.object({
  business: z.string().trim().min(1).max(300),
  location: z.string().trim().min(1).max(300),
  stage: z.enum(["opening", "existing"]),
  useCache: z.boolean().optional(),
  onlyLane: laneNameSchema.optional(),
  briefId: z.string().trim().max(80).optional(),
  clarification: z.string().trim().max(300).optional(),
  lang: z.string().trim().max(20).optional(),
});
export type BriefRequest = z.infer<typeof briefRequestSchema>;

export const askRequestSchema = z
  .object({
    briefId: z.string().trim().min(1).max(80).optional(),
    brief: briefSchema.optional(),
    question: z.string().trim().min(1).max(300),
    lang: z.string().trim().max(20).optional(),
  })
  .refine((value) => Boolean(value.brief || value.briefId), {
    message: "A brief is required.",
  });
