"use client";

export const runtime = 'edge';

import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import {
  getScorecard, getTemplate, updateScorecard, deleteScorecard,
  getLiveScorecard, updateMyCells, updateScorecardModules,
  type TemplateCell, type TemplateRule, type ScorecardPlayer, type CellValue, type ScorecardParticipant,
} from "@/lib/api-client";
import { guestGetScorecard, guestUpdateScorecard, guestUpdateScorecardLayout, guestDeleteScorecard, guestGetTemplate, guestFindByShareCode, guestDeleteCellValue } from "@/lib/guest-store";
import { resolveLayout } from "@/lib/layout-rules";
import ScorecardGrid, { type SaveState } from "@/components/ScorecardGrid";
import Modal from "@/components/Modal";
import { useScorecardPlayerNames } from "@/components/first-player/FirstPlayerProvider";
import ConfirmModal from "@/components/ConfirmModal";
import Link from "next/link";
import toast from "react-hot-toast";
import { HiOutlineCog, HiOutlineClipboardCopy, HiOutlineShare, HiOutlineTrash, HiOutlineLockClosed } from "react-icons/hi";

type CellAddress = { template_cell_id: string; player_id: string; entry_key: string };
type CellWrite = CellAddress & { value: string; is_hidden: number };

function cellValueKey(value: Pick<CellValue, "template_cell_id" | "player_id" | "entry_key">) {
  return `${value.template_cell_id}:${value.player_id || ""}:${value.entry_key || ""}`;
}

export default function ScorecardDetailPage() {
  const params = useParams();
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const id = params.id as string;

  const [scorecardId, setScorecardId] = useState<string>(id);
  const [isLocalGuestScorecard, setIsLocalGuestScorecard] = useState(false);
  const [cells, setCells] = useState<TemplateCell[]>([]);
  const [moduleBaseCells, setModuleBaseCells] = useState<TemplateCell[]>([]);
  const [moduleRules, setModuleRules] = useState<TemplateRule[]>([]);
  const [selectedRuleKeys, setSelectedRuleKeys] = useState<string[]>([]);
  const [updatingModules, setUpdatingModules] = useState(false);
  const [players, setPlayers] = useState<ScorecardPlayer[]>([]);
  const [values, setValues] = useState<CellValue[]>([]);
  const [templateId, setTemplateId] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [scorecardTitle, setScorecardTitle] = useState("");
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [gameDate, setGameDate] = useState("");
  const [shareCode, setShareCode] = useState<string | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [myPlayerSlotId, setMyPlayerSlotId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [liveMode, setLiveMode] = useState(false);
  const [gameMode, setGameMode] = useState<"shared" | "live">("shared");
  const [hostOnlyEditing, setHostOnlyEditing] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [privatePlayerScores, setPrivatePlayerScores] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const pollRef = useRef<AbortController>();
  const metadataPersistTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const cellSaves = useMemo(() => ({
    pending: new Map<string, CellAddress | CellWrite>(),
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    flushing: false,
    version: 0,
  }), [scorecardId]);
  const currentCellSaves = useRef(cellSaves);
  currentCellSaves.current = cellSaves;
  const playersRef = useRef(players);
  const valuesRef = useRef(values);
  const scorecardTitleRef = useRef(scorecardTitle);
  const liveModeRef = useRef(liveMode);
  const isOwnerRef = useRef(isOwner);
  const editingPlayerNameRef = useRef(false);
  playersRef.current = players;
  valuesRef.current = values;
  scorecardTitleRef.current = scorecardTitle;
  liveModeRef.current = liveMode;
  isOwnerRef.current = isOwner;

  // Wrapper that keeps valuesRef in sync (needed because persist() reads the ref
  // before React flushes state updates from setValues)
  const handleValuesChange = useCallback((newValues: CellValue[]) => {
    valuesRef.current = newValues;
    setValues(newValues);
  }, []);

  const handlePlayersChange = useCallback((newPlayers: ScorecardPlayer[]) => {
    playersRef.current = newPlayers;
    setPlayers(newPlayers);
  }, []);

  const handlePlayerNameEditingChange = useCallback((editing: boolean) => {
    editingPlayerNameRef.current = editing;
  }, []);

  // Initial load
  useEffect(() => {
    if (authLoading) return;
    let cancelled = false;
    setLoading(true);
    setSaveState("idle");
    setLiveMode(false);
    setMyPlayerSlotId(null);
    let localData = id.startsWith("guest-") ? guestGetScorecard(id) : null;
    if (!localData && id.length <= 10 && !id.includes("-")) {
      const guestScorecard = guestFindByShareCode(id);
      if (guestScorecard) localData = guestGetScorecard(guestScorecard.id);
    }

    if (localData) {
      const data = localData;
      const resolvedId = data.scorecard.id;
      setIsLocalGuestScorecard(true);
      setScorecardId(resolvedId);
      setPlayers(data.players || []);
      setValues(data.values || []);
      setTemplateId(data.scorecard.template_id);
      setTemplateName(data.scorecard.template_name || "Game");
      setScorecardTitle(data.scorecard.title || "");
      setGameDate(data.scorecard.game_date || "");
      setShareCode(null);
      setGameMode("shared");
      setHostOnlyEditing(data.scorecard.host_only_editing === 1);
      setIsLocked(data.scorecard.is_locked === 1);
      setPrivatePlayerScores(data.scorecard.private_player_scores === 1);
      setIsOwner(true);
      setSelectedRuleKeys(data.rule_keys || []);
      // If template name is missing, look it up
      if (!data.scorecard.template_name && data.scorecard.template_id) {
        if (data.scorecard.template_id.startsWith("guest-")) {
          const tpl = guestGetTemplate(data.scorecard.template_id);
          if (tpl) setTemplateName(tpl.name);
        } else {
          getTemplate(data.scorecard.template_id)
            .then(tplData => { if (!cancelled) setTemplateName(tplData.template.name); })
            .catch(() => {});
        }
      }
      if (data.cells?.length) {
        setCells(data.cells);
      } else if (data.scorecard.template_id.startsWith("guest-")) {
        const tpl = guestGetTemplate(data.scorecard.template_id);
        if (tpl) {
          setCells(tpl.cells || []);
          setModuleBaseCells(tpl.cells || []);
          setModuleRules(tpl.rules || []);
        }
      } else {
        getTemplate(data.scorecard.template_id)
          .then((tplData) => {
            if (cancelled) return;
            setModuleBaseCells(tplData.template.cells || []);
            setModuleRules(tplData.template.rules || []);
            if (!data.cells?.length) setCells(tplData.template.cells || []);
          })
          .catch(() => { if (!cancelled) toast.error("Scorecard template not found"); })
          .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
      }
      if (!data.scorecard.template_id.startsWith("guest-") && data.cells?.length) {
        getTemplate(data.scorecard.template_id).then(tplData => {
          if (cancelled) return;
          setModuleBaseCells(tplData.template.cells || []);
          setModuleRules(tplData.template.rules || []);
        }).catch(() => {});
      }
      if (data.scorecard.template_id.startsWith("guest-")) {
        const tpl = guestGetTemplate(data.scorecard.template_id);
        if (tpl) {
          setModuleBaseCells(tpl.cells || []);
          setModuleRules(tpl.rules || []);
        }
      }
      setLoading(false);
      return () => { cancelled = true; };
    }

    setIsLocalGuestScorecard(false);
    getScorecard(id)
      .then(async (data) => {
        if (cancelled) return;
        setScorecardId(data.scorecard.id);
        setPlayers(data.players || []);
        setValues(data.values || []);
        setTemplateId(data.scorecard.template_id);
        setTemplateName(data.scorecard.template_name || "Game");
        setScorecardTitle(data.scorecard.title || "");
        setGameDate(data.scorecard.game_date || "");
        setShareCode(data.scorecard.share_code || null);
        setGameMode(data.scorecard.sharing_mode === "slots" ? "live" : "shared");
        setHostOnlyEditing(data.scorecard.host_only_editing === 1);
        setIsLocked(data.scorecard.is_locked === 1);
        setPrivatePlayerScores(data.scorecard.private_player_scores === 1);
        setIsOwner(user?.id === data.scorecard.created_by);
        setSelectedRuleKeys(data.selected_rule_keys || []);

        const tplData = await getTemplate(data.scorecard.template_id);
        if (cancelled) return;
        setModuleBaseCells(tplData.template.cells || []);
        setModuleRules(tplData.template.rules || []);
        setCells(data.cells?.length ? data.cells : tplData.template.cells || []);

        if (data.scorecard.share_code && user) {
          try {
            const live = await getLiveScorecard(data.scorecard.id);
            if (cancelled) return;
            const me = live.participants.find((p: ScorecardParticipant) => p.user_id === user.id);
            if (me || data.scorecard.created_by === user.id) {
              setMyPlayerSlotId(me?.player_slot_id ?? null);
              setLiveMode(true);
              setPlayers(live.players);
              setValues(live.values);
            }
          } catch { /* not a participant */ }
        }
      })
      .catch(() => { if (!cancelled) toast.error("Scorecard not found"); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [id, user, authLoading]);

  // Live polling. CellInput keeps its own value while focused, so remote
  // changes can be applied to the rest of the table without stealing focus.
  const doPoll = useCallback(async () => {
    if (!liveMode || !scorecardId || pollRef.current) return;
    const controller = new AbortController();
    pollRef.current = controller;
    const saveVersion = cellSaves.version;
    try {
      const live = await getLiveScorecard(scorecardId, controller.signal);
      if (controller.signal.aborted) return;
      if (live.cells.length) {
        setCells(current => JSON.stringify(current) === JSON.stringify(live.cells) ? current : live.cells);
      }
      setSelectedRuleKeys(current => current.join("\u0000") === live.selected_rule_keys.join("\u0000") ? current : live.selected_rule_keys);

      // Collaboration mode is host-owned metadata. Apply it from the same
      // live response as players/values so every participant changes behavior
      // immediately when the host switches between Shared and Player Slots.
      const remoteMode = live.scorecard.sharing_mode === "slots" ? "live" : "shared";
      setGameMode(current => current === remoteMode ? current : remoteMode);
      setHostOnlyEditing(live.scorecard.host_only_editing === 1);
      setIsLocked(live.scorecard.is_locked === 1);
      setPrivatePlayerScores(live.scorecard.private_player_scores === 1);

      const mySlotId = live.participants.find(participant => participant.user_id === user?.id)?.player_slot_id ?? null;
      setMyPlayerSlotId(mySlotId);
      const privateView = remoteMode === "live" && live.scorecard.private_player_scores === 1 && !isOwner;
      const activeInput = document.activeElement;
      const focusedKey = activeInput instanceof HTMLInputElement ? activeInput.getAttribute("data-cell-key") : null;
      const previousValues = valuesRef.current;
      const next = new Map(live.values.map(value => [cellValueKey(value), value]));
      // A save may have finished after this poll started, so its snapshot
      // can predate an acknowledged edit or deletion.
      const savedDuringPoll = saveVersion !== cellSaves.version;
      for (const value of previousValues) {
        const key = cellValueKey(value);
        if (privateView && (!mySlotId || value.player_id !== mySlotId)) continue;
        if (key === focusedKey || cellSaves.pending.has(key) || savedDuringPoll) {
          next.set(key, value);
        }
      }
      for (const [key] of next) {
        // An optimistic deletion has no corresponding local row to preserve.
        const pending = cellSaves.pending.get(key);
        if (pending && !("value" in pending)) next.delete(key);
      }
      if (!savedDuringPoll || privateView) {
        const changed = next.size !== previousValues.length || previousValues.some(value => {
          const remote = next.get(cellValueKey(value));
          return !remote || remote.value !== value.value || remote.is_hidden !== value.is_hidden;
        });
        if (changed) handleValuesChange(Array.from(next.values()));
      }
      const activePlayerInput = document.activeElement;
      if (!editingPlayerNameRef.current && (!(activePlayerInput instanceof HTMLInputElement) || !activePlayerInput.hasAttribute("data-player-name-input"))) {
        if (live.players) {
          const samePlayers = playersRef.current.length === live.players.length && live.players.every((remote: ScorecardPlayer, index: number) => {
            const local = playersRef.current[index];
            return local?.id === remote.id && local.player_name === remote.player_name && local.sort_order === remote.sort_order;
          });
          if (!samePlayers) {
            playersRef.current = live.players;
            setPlayers(live.players);
          }
        }
      }
      const active = document.activeElement;
      if (!(active instanceof HTMLInputElement) || !active.hasAttribute("data-scorecard-title")) {
        const remoteTitle = live.scorecard.title || "";
        if (remoteTitle !== scorecardTitleRef.current) {
          scorecardTitleRef.current = remoteTitle;
          setScorecardTitle(remoteTitle);
        }
      }
    } catch { /* The next poll can recover from transient errors. */ }
    finally {
      if (pollRef.current === controller) pollRef.current = undefined;
    }
  }, [liveMode, scorecardId, cellSaves, user?.id, isOwner, handleValuesChange]);

  useEffect(() => {
    if (!liveMode || !scorecardId) return;
    const timer = setInterval(() => { void doPoll(); }, 3000);
    return () => {
      clearInterval(timer);
      pollRef.current?.abort();
      pollRef.current = undefined;
    };
  }, [liveMode, scorecardId, doPoll]);

  const queueCellSave = useCallback((edit: CellAddress | CellWrite) => {
    cellSaves.pending.set(cellValueKey(edit), edit);
    setSaveState("saving");
    if (cellSaves.timer) clearTimeout(cellSaves.timer);
    const flush = async () => {
      cellSaves.timer = undefined;
      if (cellSaves.flushing || !cellSaves.pending.size) return;
      const batch = new Map(cellSaves.pending);
      const writes: CellWrite[] = [];
      const deletes: CellAddress[] = [];
      for (const entry of batch.values()) {
        if ("value" in entry) writes.push(entry);
        else deletes.push(entry);
      }
      cellSaves.flushing = true;
      try {
        await updateMyCells(scorecardId, writes, deletes);
        cellSaves.version++;
        for (const [key, entry] of batch) {
          if (cellSaves.pending.get(key) === entry) cellSaves.pending.delete(key);
        }
        if (currentCellSaves.current === cellSaves) setSaveState(cellSaves.pending.size ? "saving" : "saved");
      } catch {
        if (currentCellSaves.current === cellSaves) setSaveState("error");
      } finally {
        cellSaves.flushing = false;
        // Edits made during the request are sent after it completes.
        const newerEdits = Array.from(cellSaves.pending).some(([key, entry]) => batch.get(key) !== entry);
        if (newerEdits && !cellSaves.timer) cellSaves.timer = setTimeout(flush, 300);
      }
    };
    cellSaves.timer = setTimeout(flush, 300);
  }, [cellSaves, scorecardId]);

  const handleCellUpdate = useCallback((
    cellId: string, playerId: string, value: string, isHidden: number, entryKey = ""
  ) => {
    const cell: CellWrite = { template_cell_id: cellId, player_id: playerId, entry_key: entryKey, value, is_hidden: isHidden };
    const previousValues = valuesRef.current;
    const key = cellValueKey(cell);
    const index = previousValues.findIndex(existing => cellValueKey(existing) === key);
    handleValuesChange(index < 0
      ? [...previousValues, cell]
      : [...previousValues.slice(0, index), { ...previousValues[index], ...cell }, ...previousValues.slice(index + 1)]);
    if (isLocalGuestScorecard) {
      guestUpdateScorecard(scorecardId, { values: [cell] });
      setSaveState("saved");
    } else {
      queueCellSave(cell);
    }
  }, [scorecardId, isLocalGuestScorecard, handleValuesChange, queueCellSave]);

  const handleCellDelete = useCallback((cellId: string, playerId: string, entryKey: string) => {
    if (isLocalGuestScorecard) {
      guestDeleteCellValue(scorecardId, cellId, playerId || null, entryKey);
    } else {
      queueCellSave({ template_cell_id: cellId, player_id: playerId, entry_key: entryKey });
    }
  }, [scorecardId, isLocalGuestScorecard, queueCellSave]);

  // Ensure either collaboration mode has a joinable link.
  useEffect(() => {
    if (loading || shareCode || isLocalGuestScorecard || !isOwner) return;
    const controller = new AbortController();
    fetch(`/api/scores/${scorecardId}/share`, { method: "POST", signal: controller.signal })
      .then(r => r.json())
      .then(data => {
        if (data.share_code && !controller.signal.aborted) {
          setShareCode(data.share_code);
          setLiveMode(true);
        }
      })
      .catch(() => {});
    return () => controller.abort();
  }, [gameMode, loading, shareCode, scorecardId, isLocalGuestScorecard, isOwner]);

  const handleGameModeChange = useCallback(async (mode: "shared" | "live") => {
    setGameMode(mode);
    const sharingMode = mode === "live" ? "slots" : "shared";
    if (isLocalGuestScorecard) {
      guestUpdateScorecard(scorecardId, { sharing_mode: sharingMode } as any);
      return;
    }
    try {
      await updateScorecard(scorecardId, { sharing_mode: sharingMode });
    } catch {
      toast.error("Could not update collaboration mode");
    }
  }, [scorecardId, isLocalGuestScorecard]);

  const updateEditingSettings = useCallback(async (nextHostOnlyEditing: boolean, nextIsLocked: boolean, nextPrivatePlayerScores: boolean) => {
    const previousHostOnlyEditing = hostOnlyEditing;
    const previousIsLocked = isLocked;
    const previousPrivatePlayerScores = privatePlayerScores;
    setHostOnlyEditing(nextHostOnlyEditing);
    setIsLocked(nextIsLocked);
    setPrivatePlayerScores(nextPrivatePlayerScores);

    try {
      if (isLocalGuestScorecard) {
        guestUpdateScorecard(scorecardId, {
          host_only_editing: nextHostOnlyEditing,
          is_locked: nextIsLocked,
          private_player_scores: nextPrivatePlayerScores,
        } as any);
      } else {
        await updateScorecard(scorecardId, {
          host_only_editing: nextHostOnlyEditing,
          is_locked: nextIsLocked,
          private_player_scores: nextPrivatePlayerScores,
        });
      }
    } catch {
      setHostOnlyEditing(previousHostOnlyEditing);
      setIsLocked(previousIsLocked);
      setPrivatePlayerScores(previousPrivatePlayerScores);
      toast.error("Could not update editing settings");
    }
  }, [hostOnlyEditing, isLocked, privatePlayerScores, scorecardId, isLocalGuestScorecard]);

  const saveModules = useCallback(async (nextKeys: string[]) => {
    setUpdatingModules(true);
    try {
      if (isLocalGuestScorecard) {
        const layout = resolveLayout(moduleBaseCells, moduleRules, nextKeys);
        guestUpdateScorecardLayout(scorecardId, layout.cells, nextKeys);
        setCells(layout.cells);
      } else {
        const result = await updateScorecardModules(scorecardId, nextKeys);
        setCells(result.cells);
      }
      setSelectedRuleKeys(nextKeys);
      toast.success("Scorecard options updated");
    } catch {
      toast.error("Could not update scorecard options");
    } finally {
      setUpdatingModules(false);
    }
  }, [moduleBaseCells, moduleRules, scorecardId, isLocalGuestScorecard]);

  const persistMetadata = useCallback(async () => {
    if (liveModeRef.current && !isOwnerRef.current) return;
    if (metadataPersistTimerRef.current) clearTimeout(metadataPersistTimerRef.current);
    metadataPersistTimerRef.current = setTimeout(async () => {
      const latestPlayers = playersRef.current;
      const latestTitle = scorecardTitleRef.current;
      if (isLocalGuestScorecard) {
        guestUpdateScorecard(scorecardId, { title: latestTitle, players: latestPlayers } as any);
      } else {
        try {
          // Metadata is deliberately separate from score values. This request is
          // safe in live mode and cannot overwrite another player's score.
          await updateScorecard(scorecardId, { title: latestTitle, players: latestPlayers });
        } catch { /* silent */ }
      }
    }, 250);
  }, [scorecardId, liveMode, isOwner, isLocalGuestScorecard]);

  const handleDelete = async () => {
    try {
      if (isLocalGuestScorecard) { guestDeleteScorecard(scorecardId); }
      else { await deleteScorecard(scorecardId); }
      toast.success("Deleted"); router.push("/scores");
    } catch { toast.error("Failed to delete"); }
  };

  const isReadOnly = isLocked || (hostOnlyEditing && !isOwner) || (!isOwner && gameMode === "live" && !myPlayerSlotId);
  const readOnlyMessage = isLocked
    ? "This completed scorecard is locked. No one can edit it until the host unlocks it."
    : hostOnlyEditing && !isOwner
      ? "Only the host can edit this scorecard. You can view scores as they are updated."
      : "Choose a player slot to enter scores.";

  const copyLink = async () => {
    const joinUrl = `${window.location.origin}/join/${shareCode}`;
    await navigator.clipboard.writeText(joinUrl);
    setCopied(true);
    toast.success("Link copied!");
    setTimeout(() => setCopied(false), 2000);
  };

  useScorecardPlayerNames(players.map((player) => player.player_name));

  if (authLoading || loading) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 animate-pulse space-y-4">
        <div className="h-6 w-24 bg-slate-200 rounded" />
        <div className="h-8 w-48 bg-slate-200 rounded" />
        <div className="h-96 bg-slate-100 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-2 sm:px-4 pb-6 pt-3 sm:pt-4 page-enter">
      {/* Top bar: game name + share code + settings */}
      <div className="flex flex-wrap items-start gap-3 mb-4">
        <div className="basis-full min-w-0 sm:flex-1 sm:basis-auto">
          <Link href="/scores" className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-600 mb-0.5 transition-colors">
            ← My Scores
          </Link>
          <h1 className="min-w-0 text-lg font-bold tracking-tight text-slate-900 truncate">
            {isOwner ? (
              <input
                value={scorecardTitle}
                placeholder={templateName}
                aria-label="Game name"
                data-scorecard-title=""
                onChange={e => { scorecardTitleRef.current = e.target.value; setScorecardTitle(e.target.value); persistMetadata(); }}
                className="bg-transparent outline-none border-b border-transparent focus:border-indigo-300 w-full max-w-xs"
              />
            ) : (scorecardTitle || templateName)}
          </h1>
          {gameDate && <p className="mt-0.5 text-sm font-normal text-slate-400">{new Date(gameDate).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</p>}
          {isLocked && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-rose-600"><HiOutlineLockClosed className="h-3.5 w-3.5" /> Locked</span>}
          {templateId && (
            <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs">
              <Link href={`/scorecards/${templateId}`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                View scorecard
              </Link>
              <Link href={`/history/new?template=${encodeURIComponent(templateId)}&players=${encodeURIComponent(players.map(player => player.player_name).join("|"))}`} className="text-indigo-600 hover:text-indigo-800 hover:underline">
                New game with this scorecard
              </Link>
              <Link href={`/history/new?template=${encodeURIComponent(templateId)}`} className="text-slate-500 hover:text-slate-700 hover:underline">
                New game, clear players
              </Link>
            </div>
          )}
        </div>
        <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-end">
          {shareCode && !isLocalGuestScorecard && (
            <div className="flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-3 py-1.5" title="Invite players with this code or copy the join link">
              <HiOutlineShare className="w-3.5 h-3.5 text-indigo-500" />
              <span className="text-xs font-semibold text-indigo-600">Invite</span>
              <span className="text-xs font-mono font-bold text-indigo-700 tracking-wider">{shareCode}</span>
              <button onClick={copyLink} className="text-indigo-400 hover:text-indigo-600 transition-colors" title="Copy join link" aria-label="Copy join link">
                <HiOutlineClipboardCopy className="w-3.5 h-3.5" />
              </button>
              {copied && <span className="text-[10px] text-indigo-500">Copied!</span>}
            </div>
          )}
          <button onClick={() => setSettingsOpen(true)} className="btn-secondary text-xs px-2.5 py-1.5">
            <HiOutlineCog className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scorecard table */}
      {isReadOnly && (
        <div className="mb-3 flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-800">
          <HiOutlineLockClosed className="mt-0.5 h-4 w-4 shrink-0" />
          <p>{readOnlyMessage}</p>
        </div>
      )}
      {cells.length > 0 && (
        <ScorecardGrid
          cells={cells}
          players={players}
          values={values}
          onPlayersChange={handlePlayersChange}
          onValuesChange={handleValuesChange}
          readOnly={isReadOnly}
          myPlayerSlotId={gameMode === "live" ? myPlayerSlotId : undefined}
          isOwner={isOwner}
          isLive={liveMode}
          privatePlayerScores={privatePlayerScores}
          onCellUpdate={handleCellUpdate}
          onCellDelete={handleCellDelete}
          onMetadataPersist={persistMetadata}
          onPlayerNameEditingChange={handlePlayerNameEditingChange}
          onFlushPoll={doPoll}
          saveState={saveState}
        />
      )}

      {/* Settings Modal */}
      <Modal open={settingsOpen} onClose={() => setSettingsOpen(false)} title="Game Settings">
        <div className="space-y-6">
          {isOwner && moduleRules.length > 0 && (
            <section>
              <label className="text-xs font-semibold text-slate-500 tracking-wider block mb-2">Scorecard Options</label>
              <div className="space-y-2">
                {moduleRules.map(rule => (
                  <label key={rule.rule_key} className="flex cursor-pointer items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
                    <span>
                      <span className="block text-sm font-semibold text-slate-800">{rule.label}</span>
                      {rule.help_text && <span className="mt-1 block text-xs text-slate-500">{rule.help_text}</span>}
                    </span>
                    <input
                      type="checkbox"
                      checked={selectedRuleKeys.includes(rule.rule_key)}
                      disabled={updatingModules || isLocked}
                      onChange={event => {
                        const nextKeys = event.target.checked
                          ? [...selectedRuleKeys, rule.rule_key]
                          : selectedRuleKeys.filter(key => key !== rule.rule_key);
                        void saveModules(nextKeys);
                      }}
                      className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                    />
                  </label>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">Options update this scorecard in place; entered scores are retained.</p>
            </section>
          )}
          {!isLocalGuestScorecard && (
          <div>
            <label className="text-xs font-semibold text-slate-500 tracking-wider block mb-2">Game Mode</label>
            <div className="flex items-center bg-slate-100 rounded-lg p-0.5">
              <button
                onClick={() => handleGameModeChange("shared")}
                className={`flex-1 text-xs font-medium px-3 py-2 rounded-md transition-all ${gameMode === "shared" ? "bg-white text-slate-900 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                Shared
              </button>
              <button
                onClick={() => handleGameModeChange("live")}
                className={`flex-1 text-xs font-medium px-3 py-2 rounded-md transition-all ${gameMode === "live" ? "bg-white text-indigo-700 shadow-sm" : "text-slate-500 hover:text-slate-700"}`}>
                Player Slots
              </button>
            </div>
            <p className="text-[11px] text-slate-400 mt-2">
              {gameMode === "shared"
                ? "Everyone with the link sees the same scorecard and can edit everything."
                : "Each player joins via link, picks a slot, and only edits their own scores."}
            </p>
          </div>
          )}

          {isOwner && (
            <div className="space-y-3">
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Host-only editing</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">Only you can edit scores. Guests can still view the shared scorecard.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={hostOnlyEditing}
                    onClick={() => updateEditingSettings(!hostOnlyEditing, isLocked, privatePlayerScores)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${hostOnlyEditing ? "bg-indigo-600" : "bg-slate-200"}`}
                  >
                    <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${hostOnlyEditing ? "left-6" : "left-1"}`} />
                  </button>
                </div>
              </div>

              {!isLocalGuestScorecard && (
              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Private player scores</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">In Player Slots mode, players can only view and edit their own scores. You can still see every score.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={privatePlayerScores}
                    aria-disabled={gameMode !== "live"}
                    disabled={gameMode !== "live"}
                    onClick={() => updateEditingSettings(hostOnlyEditing, isLocked, !privatePlayerScores)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition disabled:cursor-not-allowed disabled:opacity-50 ${privatePlayerScores ? "bg-indigo-600" : "bg-slate-200"}`}
                  >
                    <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${privatePlayerScores ? "left-6" : "left-1"}`} />
                  </button>
                </div>
                {gameMode !== "live" && <p className="mt-3 text-xs text-slate-400">Switch to Player Slots to enable this.</p>}
              </div>
              )}

              <div className="rounded-xl border border-slate-200 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-800">Lock scorecard</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-500">Prevent everyone, including you, from changing completed scores until you unlock it.</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isLocked}
                    onClick={() => updateEditingSettings(hostOnlyEditing, !isLocked, privatePlayerScores)}
                    className={`relative h-6 w-11 shrink-0 rounded-full transition ${isLocked ? "bg-rose-600" : "bg-slate-200"}`}
                  >
                    <span className={`absolute top-1 h-4 w-4 rounded-full bg-white shadow transition ${isLocked ? "left-6" : "left-1"}`} />
                  </button>
                </div>
                {isLocked && <p className="mt-3 flex items-center gap-1.5 text-xs font-medium text-rose-600"><HiOutlineLockClosed className="h-3.5 w-3.5" /> Scorecard locked</p>}
              </div>

              <button onClick={() => { setSettingsOpen(false); setShowDeleteConfirm(true); }}
                className="w-full flex items-center justify-center gap-2 text-sm font-medium text-rose-600 hover:text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg px-4 py-2.5 transition-colors">
                <HiOutlineTrash className="w-4 h-4" />
                Delete Scorecard
              </button>
            </div>
          )}
        </div>
      </Modal>

      <ConfirmModal
        open={showDeleteConfirm}
        onClose={() => setShowDeleteConfirm(false)}
        onConfirm={handleDelete}
        title="Delete Scorecard"
        message="Delete this scorecard permanently? This cannot be undone."
        confirmLabel="Delete"
        danger
      />
    </div>
  );
}
