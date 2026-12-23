import { getGame } from '../games/registry';
import { Home } from './Home';
import { Nard } from './nard/Nard';
import { Play } from './Play';
import { Poker } from './poker/Poker';
import { route } from './router';

export function App() {
  const r = route.value;
  if (r.name === 'nard') return <Nard key={JSON.stringify(r)} setup={r.setup} />;
  if (r.name === 'poker') return <Poker key={JSON.stringify(r)} setup={r.setup} />;
  if (r.name === 'play') {
    const def = getGame(r.gameId);
    // Key on the full route so a new hash always starts a fresh session.
    if (def) return <Play key={JSON.stringify(r)} def={def} route={r} />;
  }
  return <Home />;
}
