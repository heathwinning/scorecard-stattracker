import type { ScoredGame } from "@/lib/statistics";

export default function PlayerCountFilter({ games, value, onChange }: {
  games: ScoredGame[];
  value: number;
  onChange: (value: number) => void;
}) {
  const sizes = Array.from(new Set(games.flatMap(game => game.playerCount === null ? [] : [game.playerCount])))
    .sort((a, b) => a - b);
  return (
    <label className="min-w-0 text-sm font-semibold text-slate-700">
      Players per game
      <select className="input-field mt-1" value={value} onChange={event => onChange(Number(event.target.value))}>
        <option value={0}>Any player count</option>
        {sizes.map(size => <option key={size} value={size}>{size} {size === 1 ? "player" : "players"}</option>)}
        {value !== 0 && !sizes.includes(value) && <option value={value}>{value} {value === 1 ? "player" : "players"}</option>}
      </select>
    </label>
  );
}
