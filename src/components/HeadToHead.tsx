"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { formatScore, formatWinRate } from "./StatisticsCharts";
import PlayerCountFilter from "./PlayerCountFilter";
import { comparePlayers, summarizePlayers, summarizeScores, type ScoredGame } from "@/lib/statistics";
import { scorecardDisplayTitle } from "@/lib/scorecard-title";

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const pageSize = 10;

export default function HeadToHead({ games, initialPlayerKey }: { games: ScoredGame[]; initialPlayerKey: string }) {
  const [firstKey, setFirstKey] = useState(initialPlayerKey);
  const [secondKey, setSecondKey] = useState("");
  const [templateId, setTemplateId] = useState<string>();
  const [playerCount, setPlayerCount] = useState(0);
  const [visibleCount, setVisibleCount] = useState(pageSize);
  const players = useMemo(() => summarizePlayers(games).sort((a, b) => a.name.localeCompare(b.name)), [games]);
  const first = players.find(player => player.key === firstKey);
  const second = players.find(player => player.key === secondKey);
  const comparison = useMemo(() => comparePlayers(games, first?.key ?? "", second?.key ?? ""), [games, first?.key, second?.key]);
  const templates = Array.from(new Map(comparison.matches.map(({ game }) => [game.templateId, game.templateName])))
    .sort((a, b) => a[1].localeCompare(b[1]));
  const selectedTemplate = templateId ?? comparison.matches.at(-1)?.game.templateId ?? "";
  const filteredGames = useMemo(() => games.filter(game =>
    (!selectedTemplate || game.templateId === selectedTemplate) && (!playerCount || game.playerCount === playerCount)),
    [games, selectedTemplate, playerCount]);
  const { matches, outcomes } = useMemo(() => selectedTemplate || playerCount
    ? comparePlayers(filteredGames, first?.key ?? "", second?.key ?? "") : comparison,
  [selectedTemplate, playerCount, filteredGames, first?.key, second?.key, comparison]);
  const sizeOptions = comparison.matches.filter(({ game }) => !selectedTemplate || game.templateId === selectedTemplate).map(match => match.game);
  const comparableScores = matches.length > 0 && matches.every(({ game }) => game.templateId === matches[0].game.templateId);
  const averageFirst = comparableScores ? summarizeScores(matches.map(match => match.first))?.average : undefined;
  const averageSecond = comparableScores ? summarizeScores(matches.map(match => match.second))?.average : undefined;

  function resetGameFilter() {
    setTemplateId(undefined);
    setPlayerCount(0);
    setVisibleCount(pageSize);
  }

  return (
    <section aria-label="Head-to-head statistics" className="space-y-4">
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <label className="min-w-0 text-sm font-semibold text-slate-700">
          First player
          <select className="input-field mt-1" value={first?.key ?? ""} onChange={event => {
            setFirstKey(event.target.value);
            resetGameFilter();
          }}>
            <option value="">Choose a player</option>
            {players.map(player => <option key={player.key} value={player.key} disabled={player.key === second?.key}>{player.name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-semibold text-slate-700">
          Second player
          <select className="input-field mt-1" value={second?.key ?? ""} onChange={event => {
            setSecondKey(event.target.value);
            resetGameFilter();
          }}>
            <option value="">Choose a player</option>
            {players.map(player => <option key={player.key} value={player.key} disabled={player.key === first?.key}>{player.name}</option>)}
          </select>
        </label>
        <label className="min-w-0 text-sm font-semibold text-slate-700">
          Game
          <select className="input-field mt-1" value={selectedTemplate} disabled={templates.length < 2}
            onChange={event => { setTemplateId(event.target.value); setPlayerCount(0); setVisibleCount(pageSize); }}>
            <option value="">All games</option>
            {templates.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <PlayerCountFilter games={sizeOptions} value={playerCount} onChange={count => {
          setPlayerCount(count);
          setVisibleCount(pageSize);
        }} />
      </div>

      {!first || !second || !matches.length ? (
        <div className="empty-state">
          <p className="empty-state-title">{first && second ? "No comparable games together" : "Choose two players to compare"}</p>
          <p className="empty-state-desc">{first && second
            ? "This pair needs a game with visible, ranked results."
            : "See how two players scored in games they played together."}</p>
        </div>
      ) : (
        <>
          <section className="card p-4 sm:p-5" aria-labelledby="head-to-head-record">
            <h2 id="head-to-head-record" className="font-bold text-slate-900">Head-to-head record</h2>
            <p className="mt-1 text-sm text-slate-500">{matches.length} {matches.length === 1 ? "game" : "games"} compared</p>
            <dl className="mt-4 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3 text-center">
              <div className="min-w-0 rounded-lg bg-indigo-50 p-3">
                <dt className="break-words text-sm font-semibold text-indigo-800">{first.name}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-indigo-950">{outcomes.win} <span className="text-xs font-medium">{outcomes.win === 1 ? "win" : "wins"}</span></dd>
                <dd className="text-xs text-indigo-700">{formatWinRate(outcomes.win / matches.length)} win rate</dd>
                {averageFirst !== undefined && <dd className="mt-2 text-xs text-slate-600">Average score {formatScore(averageFirst)}</dd>}
              </div>
              <div className="rounded-lg bg-slate-100 px-3 py-3">
                <dt className="text-sm font-semibold text-slate-700">Ties</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{outcomes.tie}</dd>
              </div>
              <div className="min-w-0 rounded-lg bg-violet-50 p-3">
                <dt className="break-words text-sm font-semibold text-violet-800">{second.name}</dt>
                <dd className="mt-1 text-2xl font-bold tabular-nums text-violet-950">{outcomes.loss} <span className="text-xs font-medium">{outcomes.loss === 1 ? "win" : "wins"}</span></dd>
                <dd className="text-xs text-violet-700">{formatWinRate(outcomes.loss / matches.length)} win rate</dd>
                {averageSecond !== undefined && <dd className="mt-2 text-xs text-slate-600">Average score {formatScore(averageSecond)}</dd>}
              </div>
            </dl>
            <div aria-hidden="true" className="mt-4 flex h-2.5 overflow-hidden rounded-full bg-slate-200">
              <div className="bg-indigo-600" style={{ flex: outcomes.win }} />
              <div className="bg-slate-300" style={{ flex: outcomes.tie }} />
              <div className="bg-violet-500" style={{ flex: outcomes.loss }} />
            </div>
            <p className="mt-3 text-xs text-slate-500">A head-to-head win means finishing ahead of the other player, even if someone else won the game. Ties count in the win-rate denominator.</p>
          </section>

          <section className="card min-w-0" aria-labelledby="head-to-head-history">
            <h2 id="head-to-head-history" className="px-4 py-4 font-bold text-slate-900 sm:px-5">Games together</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs text-slate-600">
                  <tr>
                    <th scope="col" className="px-4 py-3 sm:px-5">Scorecard</th>
                    <th scope="col" className="px-3 py-3 text-right">{first.name}</th>
                    <th scope="col" className="px-3 py-3 text-right">{second.name}</th>
                    <th scope="col" className="px-4 py-3 sm:px-5">Ahead</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matches.slice(-visibleCount).reverse().map(({ game, first: left, second: right, outcome }) => (
                    <tr key={game.id}>
                      <th scope="row" className="px-4 py-3 font-medium sm:px-5">
                        <Link href={`/scores/${game.id}`} className="text-indigo-700 hover:underline">
                          {scorecardDisplayTitle(game.title, game.templateName, game.date)}
                        </Link>
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          {game.templateName} · {game.playerCount} players · {Number.isFinite(Date.parse(game.date)) ? dateFormat.format(new Date(game.date)) : "Unknown date"}
                        </p>
                      </th>
                      <td className="px-3 py-3 text-right tabular-nums">{formatScore(left.score)}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{formatScore(right.score)}</td>
                      <td className="px-4 py-3 font-medium text-slate-700 sm:px-5">{outcome === "tie" ? "Tie" : outcome === "win" ? first.name : second.name}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {visibleCount < matches.length && (
              <div className="border-t border-slate-100 px-4 py-3 sm:px-5">
                <button type="button" className="btn-secondary" onClick={() => setVisibleCount(count => count + pageSize)}>Show more games</button>
              </div>
            )}
          </section>
        </>
      )}
    </section>
  );
}
