# Divine Route for PoE2

## Deploy to Netlify

Connect the repository and deploy `main`. Leave the base directory blank when `package.json` is at the repository root. Netlify reads `netlify.toml`, runs `npm run build` and publishes `dist`. Keep this file in the repository so Netlify installs both proxy rules. No function or shared API key is required.

- The app fetches completed hourly snapshots from GGG through `/api/market/<hour>` and optional item labels through `/api/names`. The hour is a Unix timestamp in seconds. These requests exclude keys and portfolio data.
- The browser sends model checks and reviews directly to `https://api.openai.com` with the key entered in Settings. Keep keys out of the repository, Netlify configuration and Vite build variables.
- The hosted app and the local app use separate browser storage. To move your portfolio, export a backup in Settings, restore it on the new site and enter your key there.

## Run locally

Use Node.js 22.12 or newer. From the folder containing `package.json`, run the following commands on first use.

```sh
npm ci
npm run build
npm start
```

Open http://127.0.0.1:4178 in a regular browser profile. Keep this exact address. Different hosts, ports, browser profiles and private windows use different storage. On subsequent launches use `npm start` or double-click Start.cmd on Windows. Leave the terminal open while using the app. Press Ctrl+C to stop it.

## Start trading

1. To migrate an existing portfolio, choose Settings > Export backup in Divine Route 1.1. Choose Settings > Restore backup in React and select the JSON file. Restoring replaces the portfolio and turns off automatic reviews.
2. Choose your league. Edit inventory and enter balances available for trading. Enter your gold to apply a spending limit. Existing Divine Orbs stay protected by default.
3. In Settings, enter your OpenAI API key once and choose Save settings. Check models requests the model list. Test review uses a small billable request with no inventory data. Choose a model supporting structured outputs through the Responses API.
4. The app checks for completed PoE2 hours on startup and as each hour passes. Use Sync rates to check again. The first sync fetches up to six hourly samples. Once history is populated, the next hourly update normally fetches just one. These are historical rates. Use Markets to import official GGG JSON, view history or enter a directional quote for 15 minutes.
5. Compare routes. Review market sends your balance summary, limits and up to twelve ranked routes with rate history to OpenAI. The model selects a route or advises holding. Automatic review after a fill is optional and uses one request when candidates exist.
6. Check all prices and fees in game. Record only the actual fill and actual gold spent. The app recomputes from your new balances. Undo last fill in Trade log reverses the most recent fill. Editing inventory sets a new baseline.
7. Try practice uses sample data and skips AI requests. The standalone HTML preview runs only this practice mode.

## Data and credentials

The API key lives in localStorage under `divine-route.openai-key` as plain text. Scripts running on this site can read it. Use a trusted device and browser profile. Forget key removes the entry. Export backup excludes the key. The older Windows encrypted key does not migrate. Clearing site data removes local settings and history.

Portfolio balances, quotes, model, limits and trade logs use a separate localStorage entry. Market history uses IndexedDB. Keep a backup before clearing browser data or changing machines. Use one active editing window.

The local Node service listens only on 127.0.0.1. It forwards your key to api.openai.com only for AI requests. Market calls use web.poecdn.com, with optional item labels from PathOfBuildingCommunity on GitHub. The server does not save keys. No game actions run automatically.

## Calculations

The planner uses the lower of the last hourly volume ratio and recent median, applies your rate buffer and volume cap, then rounds to whole items. Hourly estimates expire two hours after the hour ends. Prices and fees for smaller quote quantities scale proportionally. Missing fees require a manual check. Each route starts from one holding and includes up to three steps. It compares conversion or loop results against the starting value. A direct conversion is not profit.

## Develop

Stop the local production server first. Both local modes use the same fixed address so the key survives switching modes. Run the commands from the project root.

```sh
npm ci
npm run dev
```

Build the app and practice preview before running the tests. The React tests use the compiled JavaScript.

```sh
npm run build
npm test
```

- src/App.jsx coordinates navigation, portfolio state and AI selections.
- src/components contains the forms, settings, planner, markets and trade log.
- src/lib/storage.js handles localStorage, backups and IndexedDB.
- src/lib/engine.js computes volume ratios, candidate trades and fills.
- src/lib/useMarket.js loads and caches market history.
- src/lib/api.js selects the loopback server or hosted requests.
- src/lib/openai.js builds OpenAI requests and validates decisions in both modes.
- server/api.js handles local exchange data, model access and review requests.
- server/start.js serves the compiled app. Vite uses the same API middleware during development.
- tests uses synthetic credentials, sample data and mocked network responses.

This independent tool has no affiliation with Grinding Gear Games.
