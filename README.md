# Main Street Co-pilot

Sourced opening briefs for a neighborhood business. Tavily retrieves public pages. Claude Opus 5.5 (`claude-opus-5-5`) reasons over those pages only.

The form runs three lanes in parallel: compliance, competitors, and local demand. The action plan appears after source checks, then updates when verification finishes. Repeat a saved business, location, and stage to load the cached brief.

## Run locally

```bash
cp .env.example .env.local
npm install
npm run dev
```

Open http://localhost:3000. Fill in `.env.local` before the first brief:

| Name | Purpose |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude API key |
| `ANTHROPIC_WORKSPACE_ID` | Workspace id (`wrkspc_…`) when the key asks for one |
| `TAVILY_API_KEY` | Tavily search key |
| `MODEL_ID` | `claude-opus-5-5` |
| `DEMO_CACHE` | `1` to read saved briefs |
| `LANE_TIMEOUT_MS` | `35000` |
| `TAVILY_TIMEOUT_MS` | `12000` |

Restart `npm run dev` after changing `.env.local`. Do not commit that file.

Buttons A, B, and C fill the demo businesses: a cafe in East Austin, a food truck in Deep Ellum, and a boutique in East Austin.

```bash
npm test
npm run seed
npm run build
npm start
```

`npm run seed` calls the live APIs and writes `cache/briefs` for those three scenarios. A cached brief shows the time it was saved.

## Deploy on Vercel

Function timeouts are already in `vercel.json`: 120 seconds for `/api/brief` and 60 seconds for `/api/ask`. Hobby functions allow up to 300 seconds.

Environment variables are not in the repo. After the project exists:

1. Open the project on [vercel.com](https://vercel.com).
2. Open the **Settings** tab.
3. Click **Environment Variables** in the left sidebar. The address ends in `/settings/environment-variables`.
4. Add each name from the table above. Mark `ANTHROPIC_API_KEY`, `ANTHROPIC_WORKSPACE_ID`, and `TAVILY_API_KEY` as **Secret**. Mark the rest as **Config**. Check **Production** and save.
5. Open **Deployments**, open the latest deployment, and choose **Redeploy**. A deployment that already finished does not see variables added later.

Seeded files in `cache/briefs` and `cache/lanes` ship with the deployment. New results are stored on that function’s temporary disk, so a repeat that lands on another instance runs live again. Follow-up questions send the brief already on screen.
