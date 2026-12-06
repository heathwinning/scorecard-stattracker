-- List is a first-class numeric field type. Rebuild the table to expand the
-- SQLite CHECK constraint while preserving every template and cell value.
-- Legacy databases only. D1 keeps foreign keys enabled inside migrations.

CREATE TABLE template_cells_with_list_type (
  id TEXT PRIMARY KEY,
  template_id TEXT NOT NULL REFERENCES templates(id) ON DELETE CASCADE,
  row_pos INTEGER NOT NULL,
  col_pos INTEGER NOT NULL,
  row_span INTEGER NOT NULL DEFAULT 1,
  col_span INTEGER NOT NULL DEFAULT 1,
  cell_type TEXT NOT NULL CHECK(cell_type IN ('label', 'input:text', 'input:number', 'input:list', 'tally', 'formula', 'heading')),
  cell_key TEXT NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  formula_expr TEXT,
  per_player INTEGER NOT NULL DEFAULT 0,
  config_json TEXT DEFAULT '{}',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO template_cells_with_list_type
  (id, template_id, row_pos, col_pos, row_span, col_span, cell_type, cell_key, label, formula_expr, per_player, config_json, sort_order, created_at)
SELECT
  id, template_id, row_pos, col_pos, row_span, col_span, cell_type, cell_key, label, formula_expr, per_player, config_json, sort_order, created_at
FROM template_cells;

-- Move dependent rows to a table that references the replacement parent.
CREATE TABLE cell_values_with_list_type (
  id TEXT PRIMARY KEY,
  scorecard_id TEXT NOT NULL REFERENCES scorecards(id) ON DELETE CASCADE,
  template_cell_id TEXT NOT NULL REFERENCES template_cells_with_list_type(id) ON DELETE CASCADE,
  player_id TEXT REFERENCES scorecard_players(id) ON DELETE CASCADE,
  entry_key TEXT NOT NULL DEFAULT '',
  value TEXT NOT NULL DEFAULT '',
  is_hidden INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT INTO cell_values_with_list_type
  (id, scorecard_id, template_cell_id, player_id, entry_key, value, is_hidden, updated_at)
SELECT id, scorecard_id, template_cell_id, player_id, entry_key, value, is_hidden, updated_at
FROM cell_values;

DROP TABLE cell_values;
DROP TABLE template_cells;
ALTER TABLE template_cells_with_list_type RENAME TO template_cells;
ALTER TABLE cell_values_with_list_type RENAME TO cell_values;

CREATE INDEX idx_template_cells_template ON template_cells(template_id);
CREATE INDEX idx_cell_values_scorecard ON cell_values(scorecard_id);
CREATE UNIQUE INDEX idx_cell_values_unique ON cell_values(scorecard_id, template_cell_id, player_id, entry_key);
