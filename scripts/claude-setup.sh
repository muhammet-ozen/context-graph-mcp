#!/usr/bin/env bash
#
# Connects this server to Claude Code for the current user.
#
#   scripts/claude-setup.sh install     build the server, register it and add the hooks
#   scripts/claude-setup.sh uninstall   remove the registration, hooks and permissions
#   scripts/claude-setup.sh status      show what is set up and whether the server is running
#
# Changes ~/.claude/settings.json (hooks and permissions, a backup is kept beside it)
# and the user-level MCP server list. Safe to run more than once.
#
# PORT        port the server listens on (default 5555). Start the server with the same value.
# SKIP_BUILD  set to 1 to skip installing dependencies and building.

set -euo pipefail

PORT="${PORT:-5555}"
SERVER_NAME="context-graph"
BASE_URL="http://127.0.0.1:${PORT}"
SETTINGS="${CLAUDE_SETTINGS:-$HOME/.claude/settings.json}"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
MARKER="# context-graph-mcp"
READ_TOOLS='["mcp__context-graph__get_index","mcp__context-graph__search","mcp__context-graph__get_node","mcp__context-graph__impact"]'

# jq helpers that remove everything this script adds, leaving other settings alone.
JQ_STRIP='
  def ours: (.command // "") | test("# context-graph-mcp$|127\\.0\\.0\\.1:[0-9]+/hooks/(session-start|pre-tool-use)|Unsaved knowledge for context-graph");
  def strip:
    (if .hooks then
       .hooks |= with_entries(.value |= (map(.hooks = ((.hooks // []) | map(select(ours | not)))) | map(select((.hooks | length) > 0))))
       | .hooks |= with_entries(select((.value | length) > 0))
     else . end)
    | (if .hooks == {} then del(.hooks) else . end)
    | (if .permissions.allow then .permissions.allow |= map(select(startswith("mcp__context-graph__") | not)) else . end)
    | (if .permissions.allow == [] then del(.permissions.allow) else . end)
    | (if .permissions == {} then del(.permissions) else . end);
'

say() { printf '%s\n' "$*"; }
fail() { printf 'error: %s\n' "$*" >&2; exit 1; }

require() {
  for tool in "$@"; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is required but was not found on PATH"
  done
}

build() {
  [ "${SKIP_BUILD:-0}" = "1" ] && return
  say "Installing dependencies and building..."
  cd "$PROJECT_DIR"
  # npm 10 can fail to resolve this project's dependencies; fall back to npm 11.
  npm ci --silent 2>/dev/null || npx --yes npm@11 ci --silent
  npm run build --silent
}

write_settings() {
  local filter="$1"; shift
  mkdir -p "$(dirname "$SETTINGS")"
  [ -f "$SETTINGS" ] || echo '{}' > "$SETTINGS"
  jq -e . "$SETTINGS" >/dev/null 2>&1 || fail "$SETTINGS is not valid JSON; fix it and run again"
  cp "$SETTINGS" "$SETTINGS.context-graph.bak"
  local next
  next="$(mktemp)"
  jq "$@" "${JQ_STRIP}${filter}" "$SETTINGS" > "$next"
  # Write through the existing file so a symlinked settings.json and its permissions survive.
  cat "$next" > "$SETTINGS"
  rm -f "$next"
}

install() {
  require node npm jq curl claude
  build

  local post="curl -sf -X POST -H \"content-type: application/json\" --data-binary @-"
  local start_cmd="$post -m 3 $BASE_URL/hooks/session-start 2>/dev/null || true $MARKER"
  local edit_cmd="$post -m 2 $BASE_URL/hooks/pre-tool-use 2>/dev/null || true $MARKER"
  local compact_cmd="echo \"In the summary, add a section titled Unsaved knowledge for context-graph. List in it, verbatim, every decision, constraint, rule or instruction the user stated in this conversation that was not saved with a context-graph tool (save_node or add_entry). Write None if there are none.\" $MARKER"

  write_settings '
    strip
    | .permissions.allow = ((.permissions.allow // []) + $tools)
    | .hooks.SessionStart += [{hooks: [{type: "command", timeout: 5, command: $start}]}]
    | .hooks.PreToolUse += [{matcher: "Edit|Write", hooks: [{type: "command", timeout: 5, command: $edit}]}]
    | .hooks.PreCompact += [{hooks: [{type: "command", command: $compact}]}]
  ' --argjson tools "$READ_TOOLS" --arg start "$start_cmd" --arg edit "$edit_cmd" --arg compact "$compact_cmd"
  say "Hooks and read-tool permissions written to $SETTINGS"

  claude mcp remove "$SERVER_NAME" -s user >/dev/null 2>&1 || true
  claude mcp add-json --scope user "$SERVER_NAME" \
    "{\"type\":\"http\",\"url\":\"$BASE_URL/mcp\",\"alwaysLoad\":true}" >/dev/null
  say "MCP server \"$SERVER_NAME\" registered for all your projects at $BASE_URL/mcp"

  say ""
  say "Done. Start the server before opening a Claude session:"
  say "  cd $PROJECT_DIR && PORT=$PORT npm run start:prod"
  say "Then check /mcp inside Claude: $SERVER_NAME should be connected."
}

uninstall() {
  require jq claude
  if [ -f "$SETTINGS" ]; then
    write_settings 'strip'
    say "Hooks and permissions removed from $SETTINGS"
  fi
  claude mcp remove "$SERVER_NAME" -s user >/dev/null 2>&1 || true
  say "MCP server \"$SERVER_NAME\" unregistered. Your saved graph in $PROJECT_DIR/data is untouched."
}

status() {
  require jq curl
  if curl -sf -m 2 -o /dev/null "$BASE_URL/graph"; then
    say "server:      running at $BASE_URL (graph page: $BASE_URL/graph)"
  else
    say "server:      not running on port $PORT"
  fi
  local hooks=0
  if [ -f "$SETTINGS" ]; then
    hooks="$(jq '[.hooks // {} | .[] | .[] | (.hooks // [])[] | select((.command // "") | contains("context-graph"))] | length' "$SETTINGS")"
  fi
  say "hooks:       $hooks of 3 present in $SETTINGS"
  if command -v claude >/dev/null 2>&1 && claude mcp get "$SERVER_NAME" >/dev/null 2>&1; then
    say "registered:  yes"
  else
    say "registered:  no"
  fi
}

case "${1:-}" in
  install) install ;;
  uninstall) uninstall ;;
  status) status ;;
  *) say "usage: $0 install | uninstall | status"; exit 1 ;;
esac
