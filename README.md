# browserboard

Classic board games (checkers and chess) running entirely in your browser. Play the computer at five difficulty levels, or a friend on the same screen. There is also Nard (long backgammon) for two players, with 8 to 20 checkers a side, optional rules, matches and several board designs, and a Texas Hold'em chip tracker for 2–8 players with a real deck of cards (or turn on "Show cards" and the app deals from a 6-deck shoe, and computer players at five levels can join). No server, no sign-up; games are saved in your browser. The interface is available in English, German and Russian (switch on the home page).

## Install as an app

The site is a Progressive Web App. On Android (phone or tablet), open it in Chrome and choose **Install app** from the banner or the ⋮ menu. It then opens full screen from your home screen and works offline. On desktop Chrome or Edge, use the install icon in the address bar. On iPhone and iPad, use Safari's **Share → Add to Home Screen**.

## Development

```sh
npm install
npm run dev      # http://localhost:5173
npm test         # unit + perft tests
npm run build    # static site in dist/
```

## Deployment

Pushing to `main` runs `.github/workflows/deploy.yml`, which lints, tests, builds and publishes `dist/` to GitHub Pages. One-time setup: **Settings → Pages → Source: GitHub Actions**. For a custom domain, add `public/CNAME`.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design.
