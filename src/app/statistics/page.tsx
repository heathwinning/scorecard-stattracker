"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { HiOutlineChartBar } from "react-icons/hi";
import { useAuth } from "@/components/AuthProvider";
import HeadToHead from "@/components/HeadToHead";
import PlayerCountFilter from "@/components/PlayerCountFilter";
import PlayerNameGroups from "@/components/PlayerNameGroups";
import { formatScore, formatWinRate, formatWinsVsExpected, ScoreTrend, WinsChart } from "@/components/StatisticsCharts";
import { deletePlayerNameGroup, getStatisticsHistory, getTemplate, savePlayerNameGroup } from "@/lib/api-client";
import { getAllGuestData } from "@/lib/guest-store";
import { cleanPlayerName, type PlayerNameGroup } from "@/lib/player-names";
import type { UserProfile } from "@/lib/player-profile";
import { applyPlayerNameGroups, buildStatistics, summarizePlayers, summarizeScores, type ScoredGame, type StatisticsHistory } from "@/lib/statistics";

const guestGroupsKey = "guest_player_name_groups";

function guestNameGroups(): PlayerNameGroup[] {
  try {
    const value = JSON.parse(localStorage.getItem(guestGroupsKey) || "[]");
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

async function guestStatisticsHistory(): Promise<StatisticsHistory> {
  const { scorecards, scores, templates } = getAllGuestData();
  const history: StatisticsHistory = { scorecards: [], players: [], values: [], templateCells: Object.create(null) };
  for (const template of templates) history.templateCells[template.id] = template.cells;
  const missingTemplates = new Set<string>();
  for (const card of scorecards) {
    const saved = scores[card.id];
    if (!saved?.players.length || !saved.values.length) continue;
    history.scorecards.push({ ...card, cells: saved.cells });
    history.players.push(...saved.players.map(player => ({ ...player, scorecard_id: card.id })));
    history.values.push(...saved.values.map(value => ({ ...value, scorecard_id: card.id })));
    if (!saved.cells?.length && !history.templateCells[card.template_id] && !card.template_id.startsWith("guest-")) {
      missingTemplates.add(card.template_id);
    }
  }
  await Promise.all(Array.from(missingTemplates, async id => {
    const { template } = await getTemplate(id);
    history.templateCells[id] = template.cells;
  }));
  return history;
}

function Summary({ items }: { items: { label: string; value: string | number }[] }) {
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      {items.map(({ label, value }) => (
        <div key={label} className="card min-w-0 p-4">
          <dt className="text-sm font-medium text-slate-500">{label}</dt>
          <dd className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-slate-900">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Statistics({ games, groups, profile }: { games: ScoredGame[]; groups: PlayerNameGroup[]; profile: UserProfile | null }) {
  const [selectedGameId, setGameId] = useState<string>();
  const [selectedPlayerKey, setPlayerKey] = useState<string>();
  const [scoreGameId, setScoreGameId] = useState("");
  const [showComparison, setShowComparison] = useState(false);
  const [playerCount, setPlayerCount] = useState(0);
  const [adjustForPlayerCount, setAdjustForPlayerCount] = useState(false);

  const templates = useMemo(() => {
    const names = new Map(games.map(game => [game.templateId, game.templateName]));
    return Array.from(names).sort((a, b) => a[1].localeCompare(b[1]));
  }, [games]);
  const playerNames = useMemo(() =>
    new Map(games.flatMap(game => game.players.map(({ key, name }) => [key, name] as const))), [games]);
  const defaultPlayerKey = useMemo(() => {
    if (!profile) return;
    const sources = [
      JSON.stringify(["account", profile.id]),
      JSON.stringify(["name", cleanPlayerName(profile.player_name).toLowerCase(), 1]),
    ];
    for (const source of sources) {
      const group = groups.find(group => group.sources.includes(source));
      if (group && playerNames.has(`group:${group.id}`)) return `group:${group.id}`;
      if (playerNames.has(source)) return source;
    }
  }, [profile, groups, playerNames]);
  const playerKey = selectedPlayerKey === "" || (selectedPlayerKey && playerNames.has(selectedPlayerKey))
    ? selectedPlayerKey : defaultPlayerKey;
  const playerGames = useMemo(() => playerKey
    ? games.filter(game => game.players.some(result => result.key === playerKey)) : games, [games, playerKey]);
  const gameId = selectedGameId ?? playerGames.at(-1)?.templateId ?? "";
  const templateGames = useMemo(() => games.filter(game => !gameId || game.templateId === gameId), [games, gameId]);
  const filteredGames = useMemo(() => playerCount ? templateGames.filter(game => game.playerCount === playerCount) : templateGames,
    [templateGames, playerCount]);
  const players = useMemo(() => summarizePlayers(filteredGames), [filteredGames]);
  const player = players.find(player => player.key === playerKey);
  const viewGames = player ? filteredGames.filter(game => game.players.some(result => result.key === player.key)) : filteredGames;
  const scoreTemplates = new Set(viewGames.map(game => game.templateId));
  const currentScoreGameId = scoreTemplates.has(scoreGameId) ? scoreGameId : viewGames[viewGames.length - 1]?.templateId;
  const scoreGames = viewGames.filter(game => game.templateId === currentScoreGameId);
  const scoresFor = (game: ScoredGame) => player ? game.players.filter(result => result.key === player.key) : game.players;
  const scoreSummary = summarizeScores(scoreGames.flatMap(scoresFor));
  const points = scoreGames.map(game => ({ game, value: summarizeScores(scoresFor(game))!.average }));
  const summary = player ? [
    { label: "Games with scores", value: player.games },
    { label: "Wins", value: player.outcomes.win },
    adjustForPlayerCount
      ? { label: "Wins vs. expected", value: formatWinsVsExpected(player.winsVsExpected) }
      : { label: "Win rate", value: formatWinRate(player.winRate) },
    { label: "Ties", value: player.outcomes.tie },
  ] : [
    { label: "Games with scores", value: viewGames.length },
    { label: "Players", value: players.length },
    { label: "Games with a winner", value: viewGames.filter(game => game.players.some(player => player.outcome === "win")).length },
    { label: "Tied games", value: viewGames.filter(game => game.players.some(player => player.outcome === "tie")).length },
  ];
  const outcomes = player ? [
    { key: "win", label: "Wins", value: player.outcomes.win },
    { key: "loss", label: "Losses", value: player.outcomes.loss },
    { key: "tie", label: "Ties", value: player.outcomes.tie },
  ] : players.filter(player => player.winRate !== undefined).map(player => ({
    key: player.key, label: player.name, value: player.outcomes.win,
  }));
  const adjustedBars = players.flatMap(player => player.winsVsExpected === undefined ? [] : [{
    key: player.key, label: player.name, value: player.winsVsExpected,
  }]).sort((a, b) => b.value - a.value);
  const showAdjustedChart = adjustForPlayerCount && !player;

  function selectPlayer(key: string) {
    setPlayerKey(key);
    if (selectedGameId === undefined) setPlayerCount(0);
  }

  const viewOptions = (
    <div className="flex flex-wrap gap-1" role="group" aria-label="Statistics view">
      <button type="button" aria-pressed={!showComparison} className={!showComparison ? "btn-secondary" : "btn-ghost"} onClick={() => setShowComparison(false)}>Overview</button>
      <button type="button" aria-pressed={showComparison} className={showComparison ? "btn-secondary" : "btn-ghost"} onClick={() => setShowComparison(true)}>Head-to-head</button>
    </div>
  );

  if (showComparison) {
    return <div className="space-y-4">{viewOptions}<HeadToHead games={games} initialPlayerKey={playerKey || defaultPlayerKey || ""} /></div>;
  }

  const filters = (
    <div className="card grid gap-3 p-4 sm:grid-cols-3">
      <label className="min-w-0 text-sm font-semibold text-slate-700">
        Game
        <select className="input-field mt-1" value={gameId} onChange={event => {
          setGameId(event.target.value);
          setScoreGameId("");
          setPlayerCount(0);
        }}>
          <option value="">All games</option>
          {templates.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
      </label>
      <label className="min-w-0 text-sm font-semibold text-slate-700">
        Player
        <select className="input-field mt-1" value={playerKey ?? "choose-player"} onChange={event => selectPlayer(event.target.value)}>
          <option value="choose-player" disabled>Choose a player</option>
          <option value="">All players</option>
          {Array.from(playerNames).sort((a, b) => a[1].localeCompare(b[1])).map(([key, name]) =>
            <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <PlayerCountFilter games={templateGames} value={playerCount} onChange={setPlayerCount} />
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700 sm:col-span-3">
        <input type="checkbox" className="accent-indigo-600" checked={adjustForPlayerCount}
          onChange={event => setAdjustForPlayerCount(event.target.checked)} />
        Adjust wins for player count
      </label>
      {adjustForPlayerCount && (
        <p className="text-xs leading-relaxed text-slate-500 sm:col-span-3">
          Expected wins add 1 ÷ player count for each ranked game. First-place ties split one win. A result of 1× matches the equal-chance baseline.
        </p>
      )}
    </div>
  );

  if (!player && playerKey !== "") {
    return (
      <div className="space-y-4">
        {viewOptions}
        {filters}
        <div className="empty-state">
          <p className="empty-state-title">{playerKey ? "No scores for this player with these filters" : "Choose a player to view their statistics"}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {viewOptions}
      {filters}
      <Summary items={summary} />

      <div className="grid gap-4 lg:grid-cols-5">
        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-3" aria-labelledby="score-trend-heading">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="score-trend-heading" className="font-bold text-slate-900">Score trend</h2>
              <p className="text-sm text-slate-500">{player ? "Recorded score" : "Average score per game"}</p>
            </div>
            {scoreTemplates.size > 1 ? (
              <select aria-label="Game for score trend" className="input-field !w-auto max-w-full" value={currentScoreGameId} onChange={event => setScoreGameId(event.target.value)}>
                {templates.filter(([id]) => scoreTemplates.has(id)).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
              </select>
            ) : <span className="text-sm font-medium text-slate-600">{scoreGames[0]?.templateName}</span>}
          </div>
          {scoreSummary && (
            <dl className="mt-4 grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-3 text-sm">
              {[
                ["Average", scoreSummary.average],
                ["Lowest", scoreSummary.min],
                ["Highest", scoreSummary.max],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd className="font-semibold tabular-nums text-slate-900">{formatScore(Number(value))}</dd>
                </div>
              ))}
            </dl>
          )}
          <ScoreTrend key={JSON.stringify([currentScoreGameId, player?.key])} points={points} individual={!!player} />
        </section>

        <section className="card min-w-0 p-4 sm:p-5 lg:col-span-2" aria-labelledby="wins-heading">
          <h2 id="wins-heading" className="font-bold text-slate-900">{player ? `${player.name}’s results` : showAdjustedChart ? "Wins vs. expected" : "Wins by player"}</h2>
          <p className="text-sm text-slate-500">{player ? "Wins, losses, and ties" : "Select a player to see their record"}</p>
          {(player ? player.winRate !== undefined : (showAdjustedChart ? adjustedBars : outcomes).length > 0)
            ? <WinsChart bars={showAdjustedChart ? adjustedBars : outcomes} onSelect={player ? undefined : selectPlayer}
              formatValue={showAdjustedChart ? formatWinsVsExpected : undefined} />
            : <p className="py-12 text-center text-sm text-slate-500">No ranked results in this view.</p>}
        </section>
      </div>

      {!player && (
        <section className="card min-w-0" aria-labelledby="player-summary-heading">
          <h2 id="player-summary-heading" className="px-4 py-4 font-bold text-slate-900 sm:px-5">Player summary</h2>
          <div className="overflow-x-auto">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr>
                  <th scope="col" className="px-4 py-3 sm:px-5">Player</th>
                  {["Games", "Wins", "Losses", "Ties", "Win rate", ...(adjustForPlayerCount ? ["Wins vs. expected"] : []), ...(gameId ? ["Average", "Lowest", "Highest"] : [])].map(label => (
                    <th key={label} scope="col" className="px-3 py-3 text-right last:pr-4 sm:last:pr-5">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {players.map(player => (
                  <tr key={player.key}>
                    <th scope="row" className="whitespace-normal px-4 py-3 sm:px-5">
                      <button type="button" className="break-words text-left font-semibold text-indigo-700 hover:underline" onClick={() => selectPlayer(player.key)}>{player.name}</button>
                    </th>
                    {[player.games, player.outcomes.win, player.outcomes.loss, player.outcomes.tie, formatWinRate(player.winRate),
                      ...(adjustForPlayerCount ? [formatWinsVsExpected(player.winsVsExpected)] : []),
                      ...(gameId ? [formatScore(player.scores.average), formatScore(player.scores.min), formatScore(player.scores.max)] : [])].map((value, index) => (
                      <td key={index} className="px-3 py-3 text-right tabular-nums text-slate-700 last:pr-4 sm:last:pr-5">{value}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <p className="text-xs leading-relaxed text-slate-500">Player history uses your name groups, linked accounts, and recorded names. Results use visible saved scores and may include games in progress. Ties for first count as ties in the win rate.</p>
    </div>
  );
}

export default function StatisticsPage() {
  const { user, isGuest, loading } = useAuth();
  const source = loading ? null : user?.id || "guest";
  const guest = isGuest || !user;
  const [attempt, setAttempt] = useState(0);
  const [managing, setManaging] = useState(false);
  const [history, setHistory] = useState<{ source: string; attempt: number; games?: ScoredGame[]; groups: PlayerNameGroup[] }>();

  useEffect(() => {
    if (!source) return;
    const controller = new AbortController();
    const request = guest ? Promise.all([
      guestStatisticsHistory(),
      source !== "guest" ? getStatisticsHistory(controller.signal).catch(() => undefined) : undefined,
    ]).then(([local, shared]) => ({
      games: [...buildStatistics(local), ...(shared ? buildStatistics(shared) : [])]
        .sort((a, b) => Date.parse(a.date) - Date.parse(b.date) || a.id.localeCompare(b.id)),
      groups: guestNameGroups(),
    })) : getStatisticsHistory(controller.signal).then(data => ({
      games: buildStatistics(data), groups: data.nameGroups ?? [],
    }));
    request.then(result => {
      if (!controller.signal.aborted) setHistory({ source, attempt, ...result });
    }).catch(() => {
      if (!controller.signal.aborted) setHistory({ source, attempt, groups: [] });
    });
    return () => controller.abort();
  }, [source, attempt, guest]);

  const result = history?.source === source && history.attempt === attempt ? history : undefined;
  const games = useMemo(() => result?.games ? applyPlayerNameGroups(result.games, result.groups) : undefined, [result]);

  async function saveGroup(group: PlayerNameGroup) {
    if (!result) return;
    const saved = guest ? group : (await savePlayerNameGroup(group)).group;
    const groups = [...result.groups.filter(existing => existing.id !== saved.id), saved];
    if (guest) localStorage.setItem(guestGroupsKey, JSON.stringify(groups));
    setHistory(current => current === result ? { ...result, groups } : current);
  }

  async function removeGroup(id: string) {
    if (!result) return;
    if (!guest) await deletePlayerNameGroup(id);
    const groups = result.groups.filter(group => group.id !== id);
    if (guest) localStorage.setItem(guestGroupsKey, JSON.stringify(groups));
    setHistory(current => current === result ? { ...result, groups } : current);
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-8">
      <header className="page-header">
        <div>
          <h1 className="page-title">Statistics</h1>
          <p className="page-subtitle">Explore scores and wins from your saved games.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {(!!result?.games?.length || !!result?.groups.length) && (
            <button type="button" className="btn-primary" onClick={() => setManaging(true)}>Manage player names</button>
          )}
          <Link href="/scores" className="btn-secondary">My Scores</Link>
        </div>
      </header>
      {!result ? (
        <div role="status" className="card p-8 text-center text-sm text-slate-500">Loading statistics…</div>
      ) : !result.games ? (
        <div className="empty-state" role="alert">
          <p className="empty-state-title">Couldn’t load statistics</p>
          <button type="button" className="btn-secondary mt-2" onClick={() => setAttempt(attempt + 1)}>Try again</button>
        </div>
      ) : games?.length ? <Statistics key={source} games={games} groups={result.groups} profile={guest ? null : user} /> : (
        <div className="empty-state">
          <div className="empty-state-icon"><HiOutlineChartBar className="h-6 w-6 text-indigo-600" /></div>
          <p className="empty-state-title">No scores to chart yet</p>
          <p className="empty-state-desc">Record a score in a saved game to start tracking results.</p>
          <Link href="/scorecards" className="btn-primary mt-2">Browse Scorecards</Link>
        </div>
      )}
      {managing && result?.games && (
        <PlayerNameGroups games={result.games} groups={result.groups} guest={guest}
          onClose={() => setManaging(false)} onSave={saveGroup} onDelete={removeGroup} />
      )}
    </div>
  );
}
