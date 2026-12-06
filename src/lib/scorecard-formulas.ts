// Shared scorecard formula computation.
// Used by the unified ScorecardGrid so solo, shared, and live modes all
// evaluate formulas identically.

import type { TemplateCell, ScorecardPlayer, CellValue } from "@/lib/api-client";
import { evaluateFormula, type CellContext } from "@/lib/formula";

const num = (v?: string) => {
  const n = parseFloat(v || "");
  return Number.isFinite(n) ? n : 0;
};

const unsetValue = (cell: TemplateCell) => {
  const config = cell.config_json as Record<string, unknown>;
  return cell.cell_type === "tally" && typeof config.default === "number" ? String(config.default) : "";
};

/**
 * Compute all formula/heading-formula results for a scorecard.
 *
 * Result keys:
 * - per-player formulas: `${cellId}:${playerId}`
 * - static formulas:     `${cellId}`
 *
 * Context keys available inside formula expressions:
 * - `cell_key`           — for the current player (per-player evaluation)
 * - `player(cell_key, 1)`— a specific player's value (one-based column index)
 * - `players(cell_key)` — the total for that field across every player
 */
export function computeFormulaResults(
  cells: TemplateCell[],
  players: ScorecardPlayer[],
  values: CellValue[]
): Record<string, number> {
  const formulaCells = cells.filter(
    c => (c.cell_type === "formula" || c.cell_type === "heading") && c.formula_expr
  );
  if (!formulaCells.length) return {};

  const entriesByField = new Map<string, Map<string | null, CellValue[]>>();
  for (const value of values) {
    const playerId = value.player_id || null;
    let byPlayer = entriesByField.get(value.template_cell_id);
    if (!byPlayer) {
      byPlayer = new Map();
      entriesByField.set(value.template_cell_id, byPlayer);
    }
    const entries = byPlayer.get(playerId);
    if (entries) entries.push(value);
    else byPlayer.set(playerId, [value]);
  }
  const entriesFor = (cellId: string, playerId: string | null) =>
    entriesByField.get(cellId)?.get(playerId) ?? [];

  for (const byPlayer of entriesByField.values()) {
    for (const entries of byPlayer.values()) {
      entries.sort((a, b) => Number(a.entry_key || "0") - Number(b.entry_key || "0"));
    }
  }

  const inputCells = cells.filter(c => c.cell_type !== "formula" && c.cell_type !== "heading");
  const perPlayerInputs = inputCells.filter(c => c.per_player);
  const staticInputs = inputCells.filter(c => !c.per_player);
  const hasMultipleEntries = (cell: TemplateCell) => {
    const config = cell.config_json as Record<string, unknown>;
    return cell.cell_type === "input:list" || !!config.allow_multiple || typeof config.repeatable_group === "string";
  };

  const sharedInputs: CellContext[] = [];
  const playerInputs = players.map((): CellContext[] => []);
  for (const cell of perPlayerInputs) {
    const multipleEntries = hasMultipleEntries(cell);
    players.forEach((player, playerIndex) => {
      const entries = entriesFor(cell.id!, player.id!);
      const items = multipleEntries
        ? entries.map(entry => num(entry.value))
        : [num(entries[0]?.value || unsetValue(cell))];
      const value = items.reduce((sum, item) => sum + item, 0);
      sharedInputs.push({ key: `player_${playerIndex + 1}_${cell.cell_key}`, value, items, aggregate: false });
      if (multipleEntries) {
        entries.forEach((entry, index) => {
          playerInputs[playerIndex].push({ key: `${cell.cell_key}_${entry.entry_key || "0"}`, value: items[index] });
        });
      }
      playerInputs[playerIndex].push({ key: cell.cell_key, value });
    });
  }
  for (const cell of staticInputs) {
    const value = num(entriesFor(cell.id!, null)[0]?.value || unsetValue(cell));
    sharedInputs.push({ key: cell.cell_key, value });
  }
  const perPlayerBase = sharedInputs.map(entry => entry.aggregate === false ? entry : { ...entry, aggregate: false });

  const results: Record<string, number> = {};

  // Iterate to a fixed point so formulas can reference other formulas.
  for (let pass = 0; pass < 10; pass++) {
    let changed = false;
    const formulaContext: CellContext[] = [];
    // Previously-computed formula results under qualified keys.
    formulaCells.forEach(fc => {
      if (fc.per_player) {
        players.forEach((p, playerIndex) => {
          const r = results[`${fc.id}:${p.id}`];
          if (r !== undefined) formulaContext.push({ key: `player_${playerIndex + 1}_${fc.cell_key}`, value: r, aggregate: false });
        });
      } else if (results[fc.id!] !== undefined) {
        formulaContext.push({ key: fc.cell_key, value: results[fc.id!], aggregate: false });
      }
    });

    const sharedContext = [...sharedInputs, ...formulaContext];
    formulaCells.forEach(fc => {
      if (fc.per_player) {
        players.forEach((p, index) => {
          // Only unqualified fields from the current player participate in aggregates.
          const ctx = [...perPlayerBase, ...formulaContext, ...playerInputs[index]];
          // Other per-player formulas, resolved for this player.
          formulaCells.forEach(other => {
            if (!other.per_player || other.id === fc.id) return;
            const r = results[`${other.id}:${p.id}`];
            if (r !== undefined) ctx.push({ key: other.cell_key, value: r, aggregate: false });
          });
          const r = evaluateFormula(fc.formula_expr!, ctx);
          const key = `${fc.id}:${p.id}`;
          if (results[key] !== r) { results[key] = r; changed = true; }
        });
      } else {
        const r = evaluateFormula(fc.formula_expr!, sharedContext);
        if (results[fc.id!] !== r) { results[fc.id!] = r; changed = true; }
      }
    });

    if (!changed) break;
  }
  return results;
}
