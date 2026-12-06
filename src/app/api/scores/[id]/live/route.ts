import { NextRequest, NextResponse } from "next/server";
import { getUserFromCookies } from "@/lib/auth";
import { getDB, queryFirst, queryAll } from "@/lib/db";

export const runtime = "edge";

// GET /api/scorecards/[id]/live — poll for multiplayer updates
export async function GET(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const cookieHeader = request.headers.get("cookie");
  const user = await getUserFromCookies(cookieHeader);
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = getDB();
  const lookupId = params.id;

  // Resolve share code to real ID if needed
  let scorecardId = lookupId;
  if (lookupId.length <= 10 && !lookupId.includes("-")) {
    const resolved = await queryFirst<{ id: string }>(
      db,
      "SELECT id FROM scorecards WHERE share_code = ?1",
      [lookupId.toUpperCase()]
    );
    if (resolved) scorecardId = resolved.id;
  }

  // Get scorecard
  const scorecard = await queryFirst(
    db,
    `SELECT s.*, t.name as template_name,
       COALESCE(ss.host_only_editing, 0) as host_only_editing,
       COALESCE(ss.is_locked, 0) as is_locked,
       COALESCE(svs.private_player_scores, 0) as private_player_scores
       , COALESCE(sgc.config_json, '{}') as game_config
     FROM scorecards s
     JOIN templates t ON s.template_id = t.id
     LEFT JOIN scorecard_settings ss ON ss.scorecard_id = s.id
     LEFT JOIN scorecard_visibility_settings svs ON svs.scorecard_id = s.id
     LEFT JOIN scorecard_game_configurations sgc ON sgc.scorecard_id = s.id
     WHERE s.id = ?1`,
    [scorecardId]
  );
  if (!scorecard) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Verify participant after loading the scorecard so privacy restrictions can
  // distinguish the host from a player assigned to a slot.
  const participant = await queryFirst<{ player_slot_id: string | null; role: string }>(
    db,
    "SELECT player_slot_id, role FROM scorecard_participants WHERE scorecard_id = ?1 AND user_id = ?2",
    [scorecardId, user.id]
  );
  const isOwner = scorecard.created_by === user.id;
  if (!participant && !isOwner) {
    return NextResponse.json({ error: "Not a participant" }, { status: 403 });
  }
  const playerSlotId = participant?.player_slot_id ?? null;
  const restrictToOwnScores = scorecard.private_player_scores === 1
    && scorecard.sharing_mode === "slots"
    && participant?.role !== "owner"
    && !isOwner;

  // Get players
  const players = await queryAll(
    db,
    restrictToOwnScores
      ? "SELECT * FROM scorecard_players WHERE scorecard_id = ?1 AND id = ?2 ORDER BY sort_order"
      : "SELECT * FROM scorecard_players WHERE scorecard_id = ?1 ORDER BY sort_order",
    restrictToOwnScores ? [scorecardId, playerSlotId] : [scorecardId]
  );

  // A complete set lets clients remove entries that no longer exist.
  const values = await queryAll(
    db,
    restrictToOwnScores
      ? "SELECT * FROM cell_values WHERE scorecard_id = ?1 AND player_id = ?2"
      : "SELECT * FROM cell_values WHERE scorecard_id = ?1",
    restrictToOwnScores ? [scorecardId, playerSlotId] : [scorecardId]
  );

  // Get participants
  const participants = await queryAll(
    db,
    restrictToOwnScores
      ? `SELECT sp.*, u.name as user_name FROM scorecard_participants sp
         JOIN users u ON sp.user_id = u.id
         WHERE sp.scorecard_id = ?1 AND sp.user_id = ?2`
      : `SELECT sp.*, u.name as user_name FROM scorecard_participants sp
         JOIN users u ON sp.user_id = u.id
         WHERE sp.scorecard_id = ?1`,
    restrictToOwnScores ? [scorecardId, user.id] : [scorecardId]
  );

  const layout = await queryFirst<{ cells_json: string; rules_json: string }>(
    db,
    "SELECT cells_json, rules_json FROM scorecard_layout_snapshots WHERE scorecard_id = ?1",
    [scorecardId]
  );

  return NextResponse.json(
    {
      scorecard: { ...scorecard, game_config: JSON.parse((scorecard.game_config as string) || "{}") },
      players,
      values,
      cells: layout ? JSON.parse(layout.cells_json) : [],
      selected_rule_keys: layout ? JSON.parse(layout.rules_json || "[]") : [],
      participants,
      last_updated: scorecard.updated_at,
    },
    { headers: { "Cache-Control": "no-store, no-cache, must-revalidate" } }
  );
}
