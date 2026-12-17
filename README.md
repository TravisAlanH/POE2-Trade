# Divine Route for PoE2

Extract the entire ZIP before launching. Use Node.js 22.12 or newer. The ZIP includes a compiled React build.

## Run locally

Double-click Start.cmd on Windows. Leave the terminal open while using the app. Press Ctrl+C to stop it.

From a terminal in the extracted project, run:

```sh
npm start
```

Open http://127.0.0.1:4178 in a regular browser profile. Keep this exact address. Different hosts, ports, browser profiles and private windows use different storage. The production build needs no dependency install. Do not open dist/index.html directly.

## Start trading

1. To migrate an existing portfolio, choose Settings > Export backup in Divine Route 1.1. Choose Settings > Restore backup in React and select the JSON file. Restoring replaces the portfolio and turns off automatic reviews.
2. Choose your league. Edit inventory and enter balances available for trading. Enter your gold to apply a spending limit. Existing Divine Orbs stay protected by default.
3. In Settings, enter your OpenAI API key once and choose Save settings. Check models requests the model list. Test review uses a small billable request with no inventory data. Choose a model supporting structured outputs through the Responses API.
4. Use Sync rates for completed PoE2 hours. Markets supports importing official GGG JSON files and viewing price history. Enter a directional quote to use a current offer for 15 minutes.
5. Compare routes. Review market sends your balance summary, limits and up to twelve ranked routes with rate history to OpenAI. The model selects a route or advises holding. Automatic review after a fill is optional and uses one request when candidates exist.
6. Check all prices and fees in game. Record only the actual fill and actual gold spent. The app recomputes from your new balances. Undo last fill in Trade log reverses the most recent fill. Editing inventory sets a new baseline.
7. Try practice uses sample data and skips AI requests. The standalone HTML preview runs only this practice mode.

## Data and credentials

The API key lives in localStorage under divine-route.openai-key as plain text. Use a trusted browser profile. Forget key removes the entry. Export backup excludes the key. The older Windows encrypted key does not migrate. Clearing site data removes local settings and history.

Portfolio balances, quotes, model, limits and trade logs use a separate localStorage entry. Market history uses IndexedDB. Keep a backup before clearing browser data or changing machines. Use one active editing window.

The local Node service listens only on 127.0.0.1. It forwards your key to api.openai.com only for AI requests. Market calls use web.poecdn.com, with optional item labels from PathOfBuildingCommunity on GitHub. The server does not save keys. No game actions run automatically.

## Calculations

The planner uses the lower of the last hourly volume ratio and recent median, applies your rate buffer and volume cap, then rounds to whole items. Hourly estimates expire two hours after the hour ends. Prices and fees for smaller quote quantities scale proportionally. Missing fees require a manual check. Each route starts from one holding and includes up to three steps. It compares conversion or loop results against the starting value. A direct conversion is not profit.

## Develop

Stop the production server first. Both modes use the same fixed address so the key survives switching modes. Run the commands from the project root.

```sh
npm ci
npm run dev
```

To update the included build and practice preview, then run tests:

```sh
npm run build
npm test
```

- src/App.jsx coordinates navigation, portfolio state and AI selections.
- src/components contains the forms, settings, planner, markets and trade log.
- src/lib/storage.js handles localStorage, backups and IndexedDB.
- src/lib/engine.js computes volume ratios, candidate trades and fills.
- src/lib/useMarket.js loads market history.
- server/api.js handles exchange data, model access and review requests.
- server/start.js serves the compiled app. Vite uses the same API middleware during development.
- tests uses synthetic credentials, sample data and mocked network responses.

This independent tool has no affiliation with Grinding Gear Games.
