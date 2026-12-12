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
