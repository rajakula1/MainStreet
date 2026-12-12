# Main Street Co-pilot

Sourced opening briefs for a neighborhood business. Tavily retrieves public pages. Claude reasons over those pages only.

## Run

Copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY` and `TAVILY_API_KEY`.

```bash
npm install
npm run dev
```

Open http://localhost:3000. Scenarios A, B, and C are the demo buttons.

```bash
npm test
npm run seed
```

`npm run seed` fills `cache/briefs` for the three demo scenarios. A cached brief shows the time it was saved.

## Deploy on Vercel

```bash
npx vercel
```

In the Vercel project, set the same variables as `.env.example`: `ANTHROPIC_API_KEY`, `ANTHROPIC_WORKSPACE_ID`, `TAVILY_API_KEY`, `MODEL_ID`, and `DEMO_CACHE`. Do not commit `.env.local`.

The brief route is allowed 120 seconds. Hobby functions can run up to 300 seconds, which covers one brief. Seeded files in `cache/briefs` and `cache/lanes` ship with the deployment. New results are written to `/tmp` on that function instance, so a repeat that lands on another instance runs live again. Follow-up questions send the brief already on screen, so they do not depend on that disk.
