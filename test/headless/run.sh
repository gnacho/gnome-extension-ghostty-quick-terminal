#!/usr/bin/env bash
# Integration check in an isolated headless GNOME Shell.
#
# Boots gnome-shell headless on a private session bus with private XDG
# directories, installs the packed extension there, enables it, drives it
# over D-Bus and checks the window geometry. Nothing touches the real
# session. Requires dbus-run-session, a GPU render node and ghostty.
#
# Usage: test/headless/run.sh <zip> <uuid>
set -euo pipefail

zip=$(realpath "$1")
uuid=$2
root=$(git rev-parse --show-toplevel)
sandbox=$root/build/headless

# The private environment must be in place before the session bus starts,
# because services it activates (dconf in particular) inherit it. Otherwise
# sandbox writes land in the real profile.
export XDG_CONFIG_HOME=$sandbox/config XDG_DATA_HOME=$sandbox/data XDG_CACHE_HOME=$sandbox/cache
# The checks below read labels out of gnome-extensions and the shell log, and
# both are translated. On a Spanish system `State:` reads `Estado:` and the
# harness fails on a healthy extension.
export LC_ALL=C LANGUAGE=
export WAYLAND_DISPLAY=wayland-ghostty-test GNOME_SHELL_SESSION_MODE=user
# gnome-extensions info translates its labels under non-English locales.
export LC_ALL=C.UTF-8
unset DISPLAY XDG_SESSION_ID XDG_SESSION_TYPE

if [[ "${HEADLESS_INNER:-}" != 1 ]]; then
  rm -rf "$sandbox"
  mkdir -p "$sandbox"/{config/ghostty,data,cache}
  ext_dir=$sandbox/data/gnome-shell/extensions/$uuid
  mkdir -p "$ext_dir"
  unzip -q -o "$zip" -d "$ext_dir"
  glib-compile-schemas "$ext_dir/schemas"
  exec env HEADLESS_INNER=1 dbus-run-session -- "$0" "$zip" "$uuid"
fi

# A fresh profile would show the welcome tour over everything, and hot corners
# would open the overview when the virtual pointer initializes at (0, 0).
gsettings set org.gnome.shell welcome-dialog-last-shown-version \
  "$(gnome-shell --version | awk '{print $3}')"
gsettings set org.gnome.desktop.interface enable-hot-corners false

gnome-shell --unsafe-mode --headless --wayland --no-x11 --virtual-monitor 1280x800 \
  --wayland-display "$WAYLAND_DISPLAY" > "$sandbox/shell.log" 2>&1 &
shell_pid=$!
trap 'kill $shell_pid 2>/dev/null; wait $shell_pid 2>/dev/null' EXIT

shell_call() {
  gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell --method "$@"
}
ext_call() {
  gdbus call --session --dest org.gnome.Shell \
    --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
    --method "is.abn.GhosttyQuickTerminal.$1"
}
# Evaluates JS inside the shell and prints the JSON result.
ev() {
  local out
  out=$(shell_call org.gnome.Shell.Eval "$1")
  [[ "$out" == "(true, "* ]] || { printf 'eval failed: %s\n' "$out" >&2; return 1; }
  python3 -c 'import ast,json,sys; print(json.loads(ast.literal_eval(sys.argv[1][7:-1])))' "$out"
}
ext_settings() {
  local op=$1
  shift
  GSETTINGS_SCHEMA_DIR=$sandbox/data/gnome-shell/extensions/$uuid/schemas \
    gsettings "$op" org.gnome.shell.extensions.ghostty-quick-terminal "$@"
}
fail() {
  printf 'headless: FAIL %s\n' "$1" >&2
  grep -A6 -E "$uuid|GhosttyQuickTerminal" "$sandbox/shell.log" | grep -vE 'dbus-daemon|AddMatch' | head -30 >&2
  exit 1
}
step() { printf 'headless: %s\n' "$1"; }

# Hiding is not a minimise, so assert on actor visibility.
terminal_shown() {
  ev 'JSON.stringify(global.get_window_actors().filter(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").map(a=>a.visible))'
}
# Other extensions, such as panels that react to nearby windows, go by
# Mutter's window state rather than actors, so a hidden terminal must read as
# hidden there too. Prints [is_hidden, showing_on_its_workspace] per window.
terminal_mutter_state() {
  ev 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window).filter(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").map(w=>[w.is_hidden(),w.showing_on_its_workspace()]))'
}

for _ in $(seq 1 30); do
  sleep 1
  kill -0 $shell_pid 2>/dev/null || fail 'shell exited during startup (see build/headless/shell.log)'
  shell_call org.gnome.Shell.Extensions.ListExtensions >/dev/null 2>&1 && break
done
step 'shell is up'

# The headless seat has no keyboard, and wl-copy needs one to take focus.
# A RemoteDesktop session with a virtual keyboard gives the seat one.
python3 "$root/test/headless/virtual-keyboard.py" > "$sandbox/keyboard.log" 2>&1 &
keyboard_pid=$!
trap 'kill $keyboard_pid $shell_pid 2>/dev/null; wait $keyboard_pid $shell_pid 2>/dev/null' EXIT
# Starting a RemoteDesktop session is not instant, and how long it takes
# depends on what else the machine is doing, so this waits instead of
# assuming a couple of seconds are enough.
for _ in $(seq 20); do
  sleep 1
  kill -0 $keyboard_pid 2>/dev/null || break
  grep -q 'virtual keyboard ready' "$sandbox/keyboard.log" && break
done
grep -q 'virtual keyboard ready' < "$sandbox/keyboard.log" \
  || fail 'virtual keyboard did not come up (see build/headless/keyboard.log)'
step 'virtual keyboard attached'

gnome-extensions enable "$uuid"
sleep 1
[[ -f "$sandbox/config/dconf/user" ]] || fail 'sandbox dconf database missing: writes may be leaking to the real profile'
state=$(gnome-extensions info "$uuid" | awk '/State:/ {print $2}')
[[ "$state" == ACTIVE ]] || fail "extension state is $state"
step 'extension enabled'

ext_call Toggle >/dev/null
sleep 5
json=$(ev 'JSON.stringify(global.get_window_actors().map(a=>{const w=a.meta_window;const r=w.get_frame_rect();return {app:w.get_gtk_application_id(),rect:[r.x,r.y,r.width,r.height],above:w.above,sticky:w.is_on_all_workspaces(),skip:w.skip_taskbar,visible:a.visible,minimized:w.minimized,focus:w.has_focus()}}))')
printf '%s\n' "$json" > "$sandbox/windows-shown.json"
python3 - "$json" <<'PY' || fail 'window is not where it should be'
import json, sys
wins = [w for w in json.loads(sys.argv[1]) if w['app'] == 'is.abn.GhosttyQuickTerminal']
assert len(wins) == 1, f'expected one quick terminal window, got {wins}'
w = wins[0]
# 1280x800 virtual monitor, 80 percent height by default, top position, below the panel
assert w['rect'][0] == 0 and w['rect'][2] == 1280, w
assert 0 < w['rect'][1] <= 40, w
assert abs(w['rect'][3] - (800 - w['rect'][1]) * 0.8) <= 2, w
assert w['visible'] and w['above'] and w['sticky'] and w['skip'] and not w['minimized'], w
assert w['focus'], w
print('headless: window placed at', w['rect'])
PY
visible=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$visible" == "(<true>,)" ]] || fail "Visible property is $visible"
gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
  --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/shown.png" >/dev/null
step 'screenshot saved to build/headless/shown.png'

[[ "$(ev "Main.panel.statusArea['$uuid'] ? 'present' : 'absent'")" == present ]] \
  || fail 'the panel icon is not there by default'
# The steps below were measured on a shorter terminal, which leaves room to
# grow it and to see what is behind it.
ext_settings set size 40
sleep 1

ext_call Toggle >/dev/null
sleep 2
shown=$(terminal_shown)
if [[ "$shown" != "[false]" ]]; then
  ev 'JSON.stringify(global.get_window_actors().filter(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").map(a=>({ty:a.translation_y,op:a.opacity,visible:a.visible,transitions:a.get_transition("translation-y")!==null,focus:a.meta_window.has_focus(),minimized:a.meta_window.minimized,hidden:a.meta_window.is_hidden(),animations:imports.gi.St.Settings.get().enable_animations})))' >&2
  fail "expected the window actor to be hidden, got $shown"
fi
visible=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$visible" == "(<false>,)" ]] || fail "Visible property is $visible after hide"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" != "is.abn.GhosttyQuickTerminal" ]] || fail 'the hidden terminal kept keyboard focus'
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[true,false]]" ]] || fail "Mutter still reports the hidden terminal as showing: $mutter"
step 'hidden again'

ext_call Show >/dev/null
sleep 2
shown=$(terminal_shown)
[[ "$shown" == "[true]" ]] || fail "expected the window actor to be shown again, got $shown"
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[false,true]]" ]] || fail "Mutter still reports the shown terminal as hidden: $mutter"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" == "is.abn.GhosttyQuickTerminal" ]] || fail "the shown terminal did not take focus, got $focused"
step 'shown again'

# The overview rebuilds its window list when skip-taskbar flips. That flip is
# gone now, so toggling around an overview visit must leave the shell's
# window-list code quiet and the terminal out of the list.
ev 'Main.overview.show(); "overview shown"' >/dev/null
sleep 1
overview=$(ev 'JSON.stringify(Main.overview._overview.controls._workspacesDisplay._workspacesViews.flatMap(v=>(v._workspaces??[]).flatMap(w=>w._windows.map(c=>c.metaWindow.get_gtk_application_id()))))')
[[ "$overview" != *GhosttyQuickTerminal* ]] || fail "terminal is in the overview window list: $overview"
for _ in 1 2 3 4 5 6; do
  ext_call Toggle >/dev/null
  sleep 1
done
ev 'Main.overview.hide(); "overview hidden"' >/dev/null
sleep 2
for _ in 1 2 3 4 5 6; do
  ext_call Toggle >/dev/null
  sleep 1
done
overview=$(ev 'JSON.stringify(Main.overview._overview.controls._workspacesDisplay._workspacesViews.flatMap(v=>(v._workspaces??[]).flatMap(w=>w._windows.map(c=>c.metaWindow.get_gtk_application_id()))))')
[[ "$overview" != *GhosttyQuickTerminal* ]] || fail "terminal appeared in the overview window list: $overview"
if grep -qE 'addWindow|layout_manager is null|already disposed' "$sandbox/shell.log"; then
  grep -E 'addWindow|layout_manager is null|already disposed' "$sandbox/shell.log" | head -10 >&2
  fail 'window-list errors while toggling around the overview'
fi
step 'toggling around the overview is clean'

# The workspace switch animation clones the window actors it finds, and a
# clone paints its source without the source's own visibility, transform or
# opacity, so a hidden terminal used to be drawn over the whole transition.
# Only pixels can tell, so screenshot the slowed down transition and measure
# the strip the terminal occupies: dark while it is shown and rides along,
# a bright background while it is hidden.
gsettings set org.gnome.mutter dynamic-workspaces false
gsettings set org.gnome.desktop.wm.preferences num-workspaces 2
# That reading needs a bright background, and the default wallpaper is not one
# everywhere: a JXL that does not decode in a headless session leaves a dark
# surface, so a terminal that is not drawn reads as drawn. A solid white
# colour makes the measurement depend on the terminal alone.
gsettings set org.gnome.desktop.background picture-uri ''
gsettings set org.gnome.desktop.background picture-uri-dark ''
gsettings set org.gnome.desktop.background color-shading-type solid
gsettings set org.gnome.desktop.background primary-color '#ffffff'
sleep 1
# Mean luminance of the terminal's strip, well inside it on both axes.
strip_luminance() {
  python3 - "$1" <<'PY'
import sys
import gi
gi.require_version('GdkPixbuf', '2.0')
from gi.repository import GdkPixbuf
pb = GdkPixbuf.Pixbuf.new_from_file(sys.argv[1])
px, stride, channels = pb.get_pixels(), pb.get_rowstride(), pb.get_n_channels()
total = count = 0
for y in range(80, 300, 4):
    for x in range(200, 1080, 4):
        o = y * stride + x * channels
        total += (px[o] + px[o + 1] + px[o + 2]) / 3
        count += 1
print(round(total / count))
PY
}
# Captures the terminal's strip part way through a switch to workspace $1.
switch_shot() {
  ev "imports.gi.St.Settings.get().slow_down_factor = 20; global.workspace_manager.get_workspace_by_index($1).activate(global.get_current_time()); 'switching'" >/dev/null
  gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
    --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/switch-$2.png" >/dev/null
  live=$(ev 'Main.wm._workspaceAnimation._switchData !== null ? "live" : "over"')
  ev 'imports.gi.St.Settings.get().slow_down_factor = 1; "reset"' >/dev/null
  sleep 2
  [[ "$live" == "live" ]] || fail "the $2 switch was over before the screenshot"
  strip_luminance "$sandbox/switch-$2.png"
}
ext_call Show >/dev/null
sleep 2
lum=$(switch_shot 1 shown)
[[ "$lum" -lt 100 ]] || fail "the shown terminal did not ride along the switch: luminance $lum"
ext_call Hide >/dev/null
sleep 2
lum=$(switch_shot 0 hidden)
[[ "$lum" -gt 100 ]] || fail "the hidden terminal is drawn during a workspace switch: luminance $lum"
ev 'global.workspace_manager.get_workspace_by_index(1).activate(global.get_current_time()); "ws1"' >/dev/null
sleep 1
ev 'global.workspace_manager.get_workspace_by_index(0).activate(global.get_current_time()); "ws0"' >/dev/null
sleep 1
shown=$(terminal_shown)
[[ "$shown" == "[false]" ]] || fail "hidden terminal actor became visible across workspace switch: $shown"
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[true,false]]" ]] || fail "Mutter reports the hidden terminal as showing after workspace switches: $mutter"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" != "is.abn.GhosttyQuickTerminal" ]] || fail 'hidden terminal stole focus across workspace switch'
gsettings set org.gnome.mutter dynamic-workspaces true
step 'the hidden terminal stays out of the workspace switch'

# Screen lock disables extensions and parks the Ghostty client. A hidden
# terminal must stay hidden on unlock; a visible one with autohide off stays
# visible.
ev 'Main.screenShield.lock(false); "locked"' >/dev/null
sleep 1
ev 'Main.screenShield.deactivate(false); "unlocked"' >/dev/null
sleep 1
shown=$(terminal_shown)
[[ "$shown" == "[false]" ]] || fail "hidden terminal reappeared after lock/unlock: $shown"
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[true,false]]" ]] || fail "Mutter reports the hidden terminal as showing after lock/unlock: $mutter"
visible=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$visible" == "(<false>,)" ]] || fail "Visible property is $visible after hidden lock/unlock"
has=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal HasWindow)
[[ "$has" == "(<true>,)" ]] || fail "HasWindow is $has after lock/unlock"
ext_call Show >/dev/null
sleep 2
ev 'Main.screenShield.lock(false); "locked"' >/dev/null
sleep 1
ev 'Main.screenShield.deactivate(false); "unlocked"' >/dev/null
sleep 1
shown=$(terminal_shown)
[[ "$shown" == "[true]" ]] || fail "visible terminal without autohide disappeared after lock/unlock: $shown"
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[false,true]]" ]] || fail "Mutter reports the visible terminal as hidden after lock/unlock: $mutter"
ext_call Hide >/dev/null
sleep 1
step 'lock/unlock preserves hidden and non-autohide visibility'

# The terminal's process can have a second window. Whether parked visible or
# hidden (with that window minimised so both are hidden), unlock must still
# re-adopt the parked terminal and leave the other window alone.
qt_windows='global.get_window_actors().map(a=>a.meta_window).filter(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal")'
ext_call Show >/dev/null
sleep 2
terminal_id=$(ev "String(${qt_windows}[0].get_id())")
# This window used to arrive by pressing ctrl+shift+n, and the pinned config
# unbinds that key: a second window of this process inherits the two lines
# that take away its decoration, and the extension places only the first
# window the process owns, so it would come up with nothing to grab it by
# and no way to close it. The action behind the key is still published, and
# asking the application for it is what the test wanted in the first place.
app_addr=$(ev "JSON.stringify((() => { const w = ${qt_windows}[0]; return [w.get_gtk_unique_bus_name(), w.get_gtk_application_object_path()]; })())")
read -r app_bus app_path <<<"$(python3 -c 'import json,sys; a=json.loads(sys.argv[1]); print(a[0] or "", a[1] or "")' "$app_addr")"
[[ -n "$app_bus" && -n "$app_path" ]] \
  || fail "the terminal does not say where its application actions are: $app_addr"
gdbus call --session --dest "$app_bus" --object-path "$app_path" \
  --method org.gtk.Actions.Activate 'new-window' '[]' '{}' >/dev/null \
  || fail 'the new-window action was refused'
sleep 4
count=$(ev "$qt_windows.length")
[[ "$count" == 2 ]] || fail "expected a second window of the terminal's process, got $count"
ev 'Main.screenShield.lock(false); "locked"' >/dev/null
sleep 1
ev 'Main.screenShield.deactivate(false); "unlocked"' >/dev/null
sleep 1
# [is the terminal, is_hidden, is_mapped_inhibited, is_on_all_workspaces, skip_taskbar]
windows=$(ev "JSON.stringify($qt_windows.map(w=>[String(w.get_id())===\"$terminal_id\",w.is_hidden(),w.is_mapped_inhibited(),w.is_on_all_workspaces(),w.skip_taskbar]).sort())")
[[ "$windows" == "[[false,false,false,false,false],[true,false,false,true,true]]" ]] || fail "unlock adopted the wrong window while visible: $windows"
ext_call Hide >/dev/null
sleep 1
ev "$qt_windows.find(w=>String(w.get_id())!==\"$terminal_id\").minimize(); 'minimized'" >/dev/null
sleep 1
ev 'Main.screenShield.lock(false); "locked"' >/dev/null
sleep 1
ev 'Main.screenShield.deactivate(false); "unlocked"' >/dev/null
sleep 1
# [is the terminal, is_hidden, is_mapped_inhibited, is_on_all_workspaces]
windows=$(ev "JSON.stringify($qt_windows.map(w=>[String(w.get_id())===\"$terminal_id\",w.is_hidden(),w.is_mapped_inhibited(),w.is_on_all_workspaces()]).sort())")
[[ "$windows" == "[[false,true,false,false],[true,true,true,true]]" ]] || fail "unlock adopted the wrong window of the terminal's process: $windows"
ext_call Show >/dev/null
sleep 2
focused=$(ev 'String(global.display.focus_window?.get_id())')
[[ "$focused" == "$terminal_id" ]] || fail "Show after unlock focused window $focused, not the terminal $terminal_id"
ev "$qt_windows.find(w=>String(w.get_id())!==\"$terminal_id\").delete(global.get_current_time()); 'closed'" >/dev/null
sleep 2
count=$(ev "$qt_windows.length")
[[ "$count" == 1 ]] || fail "the second window of the terminal's process did not close: $count"
ext_call Hide >/dev/null
sleep 1
step 'unlock re-adopts the parked terminal next to a second window'

# Focus returns to the window that had it before the terminal was shown.
ghostty --gtk-single-instance=false --class=is.abn.Bystander > /dev/null 2>&1 &
bystander=$!
sleep 4
ev 'Main.activateWindow(global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.Bystander")); "bystander focused"' >/dev/null
sleep 1
ext_call Show >/dev/null
sleep 2
ext_call Hide >/dev/null
sleep 2
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" == "is.abn.Bystander" ]] || fail "focus did not return to the previous window, got $focused"

# Hiding on another workspace must not pull the active workspace back to where
# the previous window or MRU fallback lives.
gsettings set org.gnome.mutter dynamic-workspaces false
gsettings set org.gnome.desktop.wm.preferences num-workspaces 2
ext_call Show >/dev/null
sleep 2
ev 'global.workspace_manager.get_workspace_by_index(1).activate(global.get_current_time()); "ws1"' >/dev/null
sleep 1
ext_call Hide >/dev/null
sleep 2
ws=$(ev 'global.workspace_manager.get_active_workspace_index()')
[[ "$ws" == "1" ]] || fail "hiding after cross-workspace switch jumped to workspace $ws"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" != "is.abn.GhosttyQuickTerminal" ]] || fail 'terminal kept focus after cross-workspace hide'

ext_call Show >/dev/null
sleep 2
ext_call Hide >/dev/null
sleep 2
ws=$(ev 'global.workspace_manager.get_active_workspace_index()')
[[ "$ws" == "1" ]] || fail "hiding on empty workspace jumped to workspace $ws"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" != "is.abn.GhosttyQuickTerminal" ]] || fail 'terminal kept focus after empty-workspace hide'
ev 'global.workspace_manager.get_workspace_by_index(0).activate(global.get_current_time()); "ws0"' >/dev/null
sleep 1
gsettings set org.gnome.mutter dynamic-workspaces true
kill $bystander 2>/dev/null
step 'focus returns to the previous window on the active workspace'

# Dragging the open edge resizes the terminal live and persists size.
ext_call Show >/dev/null
sleep 2
handle_info=$(ev '(() => {
  const Clutter = imports.gi.Clutter;
  const wa = global.get_window_actors().find(a => a.meta_window.get_gtk_application_id() === "is.abn.GhosttyQuickTerminal");
  const r = wa.meta_window.get_frame_rect();
  const wg = global.window_group.get_children();
  const handle = wg.find(c => !c.meta_window && c.reactive && c.visible && Math.abs(c.width - r.width) <= 2);
  const picked = handle ? global.stage.get_actor_at_pos(Clutter.PickMode.REACTIVE, r.x + Math.floor(r.width / 2), r.y + r.height) : null;
  const workArea = Main.layoutManager.getWorkAreaForMonitor(wa.meta_window.get_monitor());
  return JSON.stringify({
    found: Boolean(handle),
    above: handle ? wg.indexOf(handle) > wg.indexOf(wa) : false,
    cursor: handle ? handle.get_cursor_type() === Clutter.CursorType.NS_RESIZE : false,
    picked: picked === handle,
    rect: handle ? [handle.x, handle.y, handle.width, handle.height] : null,
    cx: r.x + Math.floor(r.width / 2),
    cy: r.y + r.height,
    y60: Math.round(workArea.y + workArea.height * 0.60),
    h60: Math.floor(workArea.height * 0.60),
    h50: Math.floor(workArea.height * 0.50),
    h40: Math.floor(workArea.height * 0.40),
  });
})()')
python3 - "$handle_info" <<'PY_HANDLE' || fail "resize handle missing or misstacked: $handle_info"
import json, sys
h = json.loads(sys.argv[1])
assert h['found'] and h['above'] and h['cursor'] and h['picked'], h
assert h['rect'][3] == 8 and abs(h['rect'][1] + 4 - h['cy']) <= 2, h
PY_HANDLE
read -r drag_cx drag_cy drag_y60 drag_h60 drag_h50 drag_h40 <<<"$(python3 - "$handle_info" <<'PY_COORDS'
import json, sys
h = json.loads(sys.argv[1])
print(h['cx'], h['cy'], h['y60'], h['h60'], h['h50'], h['h40'])
PY_COORDS
)"
ev 'global.__testPtr = global.stage.get_context().get_backend().get_default_seat().create_virtual_device(imports.gi.Clutter.InputDeviceType.POINTER_DEVICE); "ptr"' >/dev/null
sleep 0.3
ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $drag_cx, $drag_cy); 'warm'" >/dev/null
sleep 0.2
ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $drag_cx, $drag_cy); 'hover'" >/dev/null
sleep 0.2
ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.PRESSED); 'press'" >/dev/null
sleep 0.2
ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $drag_cx, $((drag_cy + 40))); 'drag1'" >/dev/null
sleep 0.2
ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $drag_cx, $drag_y60); 'drag2'" >/dev/null
sleep 0.2
ev 'global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.RELEASED); "release"' >/dev/null
sleep 1
drag_size=$(ext_settings get size)
[[ "$drag_size" == "60" ]] || fail "edge drag expected size 60, got $drag_size"
drag_frame=$(ev 'JSON.stringify((() => { const wa=global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r=wa.meta_window.get_frame_rect(); const h=global.window_group.get_children().find(c=>!c.meta_window&&c.reactive&&c.visible&&Math.abs(c.width-r.width)<=2); return {frame:[r.x,r.y,r.width,r.height], handleY:h?h.y:null}; })())')
python3 - "$drag_frame" "$drag_h60" <<'PY_DRAG' || fail "edge drag did not resize frame or handle: $drag_frame"
import json, sys
d = json.loads(sys.argv[1])
expected_h = int(sys.argv[2])
r = d['frame']
assert abs(r[3] - expected_h) <= 2, d
assert d['handleY'] is not None and abs(d['handleY'] + 4 - (r[1] + r[3])) <= 2, d
PY_DRAG
ext_call Hide >/dev/null
sleep 1
hidden_handles=$(ev 'global.window_group.get_children().filter(c => !c.meta_window && c.reactive && c.visible && c.width >= 1200).length')
[[ "$hidden_handles" == "0" ]] || fail "resize handle stayed visible after hide: $hidden_handles"
ext_call Show >/dev/null
sleep 1
show_h=$(ev 'global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").meta_window.get_frame_rect().height')
[[ $((show_h - drag_h60)) -ge -2 && $((show_h - drag_h60)) -le 2 ]] || fail "resized height did not persist across hide/show: got $show_h expected $drag_h60"

# Half as wide and against the left, the edge has to stay that way while it is
# dragged and not only once it is let go.
ext_settings set span 50
ext_settings set alignment start
sleep 2
frame_width() { ev 'String(global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").meta_window.get_frame_rect().width)'; }
[[ "$(frame_width)" == 640 ]] || fail "half the span is not half the width: $(frame_width)"
half_y=$(ev 'String((r => r.y + r.height)(global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").meta_window.get_frame_rect()))')
ptr_to() { ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $1, $2); 'move'" >/dev/null; sleep 0.2; }
ptr_to 300 "$((half_y - 10))"
ptr_to 300 "$half_y"
ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.PRESSED); 'press'" >/dev/null
sleep 0.2
ptr_to 300 "$((half_y - 30))"
ptr_to 300 "$((half_y - 60))"
sleep 1
dragged_width=$(frame_width)
ev 'global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.RELEASED); "release"' >/dev/null
sleep 1
[[ "$dragged_width" == 640 ]] || fail "dragging the edge changed the width to $dragged_width"
[[ "$(ext_settings get size)" -lt 60 ]] || fail 'the drag at half the span did not move the edge'
ext_settings reset span
ext_settings reset alignment
ext_settings set size 60
sleep 1
step 'dragging the edge keeps the span and the alignment'

# Window manager resize finishes through grab-op-end and also persists size.
ev "(() => { const w = global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()===\"is.abn.GhosttyQuickTerminal\").meta_window; const wa = Main.layoutManager.getWorkAreaForMonitor(w.get_monitor()); w.move_resize_frame(true, wa.x, wa.y, wa.width, $drag_h50); return 'resized'; })()" >/dev/null
sleep 0.5
ev 'global.display.emit("grab-op-end", global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").meta_window, imports.gi.Meta.GrabOp.RESIZING_S); "grab-end"' >/dev/null
sleep 0.5
wm_size=$(ext_settings get size)
[[ "$wm_size" == "50" ]] || fail "grab-op-end expected size 50, got $wm_size"
ext_settings set size 40
sleep 1
reset_h=$(ev 'global.get_window_actors().find(a=>a.meta_window.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").meta_window.get_frame_rect().height')
[[ $((reset_h - drag_h40)) -ge -2 && $((reset_h - drag_h40)) -le 2 ]] || fail "resetting size did not restore height: got $reset_h expected $drag_h40"
ext_call Hide >/dev/null
sleep 1
step 'dragging the open edge and WM resizes update size'

# Shared config: a change in the Ghostty config moves the terminal.
printf 'quick-terminal-position = bottom\n' > "$sandbox/config/ghostty/config"
sleep 2
rect=$(ev 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window).filter(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").map(w=>{const r=w.get_frame_rect();return [r.x,r.y,r.width,r.height]}))')
python3 - "$rect" <<'PY2' || fail "config change did not move the terminal: $rect"
import json, sys
[r] = json.loads(sys.argv[1])
assert r[0] == 0 and r[2] == 1280, r
assert r[1] + r[3] == 800, r
print('headless: config change moved the terminal to', r)
PY2

# Autohide: a clipboard tool borrowing focus must not hide the terminal,
# and must not hang for lack of focus while the terminal is above.
printf 'quick-terminal-position = top\nquick-terminal-autohide = true\n' > "$sandbox/config/ghostty/config"
sleep 2
ext_call Show >/dev/null
sleep 2
if ! printf 'clipboard' | timeout 5 wl-copy; then fail 'wl-copy hung or failed while the terminal was above'; fi
sleep 1
shown=$(terminal_shown)
[[ "$shown" == "[true]" ]] || fail "wl-copy hid the terminal: $shown"
[[ "$(timeout 5 wl-paste -n)" == "clipboard" ]] || fail 'clipboard content did not round-trip'
step 'wl-copy left the terminal alone'

# Autohide still hides for a real window.
ghostty --gtk-single-instance=false --class=is.abn.Bystander > /dev/null 2>&1 &
bystander=$!
sleep 4
shown=$(terminal_shown)
kill $bystander 2>/dev/null
[[ "$shown" == "[false]" ]] || fail "another window taking focus did not hide the terminal: $shown"
sleep 1
step 'autohide still works for other windows'

# With autohide on, locking while visible keeps the terminal hidden on unlock.
ext_call Show >/dev/null
sleep 2
ev 'Main.screenShield.lock(false); "locked"' >/dev/null
sleep 1
ev 'Main.screenShield.deactivate(false); "unlocked"' >/dev/null
sleep 1
shown=$(terminal_shown)
[[ "$shown" == "[false]" ]] || fail "autohide terminal reappeared after lock/unlock: $shown"
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[true,false]]" ]] || fail "Mutter reports the autohide terminal as showing after lock/unlock: $mutter"
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : null')
[[ "$focused" != "is.abn.GhosttyQuickTerminal" ]] || fail 'autohide terminal kept focus after lock/unlock'
step 'autohide terminal stays hidden after lock/unlock'

# A process that outlives its last window must be replaced, not waited on.
# A config-file passed after the extension's own overrides wins over them.
printf 'quit-after-last-window-closed = false\n' > "$sandbox/linger.conf"
ext_settings set extra-args "['--config-file=$sandbox/linger.conf']"
pid=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid()')
kill "$pid"
sleep 2
ext_call Show >/dev/null
sleep 4
ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").delete(global.get_current_time()); "closed"' >/dev/null
sleep 3
pgrep -f -- 'linger.conf' >/dev/null || fail 'lingering Ghostty process expected but not found'
ext_call Toggle >/dev/null
sleep 5
has=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal HasWindow)
[[ "$has" == "(<true>,)" ]] || fail "toggle after a windowless process did not bring a window back: $has"
ext_settings reset extra-args
step 'windowless process is replaced on toggle'

# The panel icon comes and goes with the setting and toggles the terminal
# when clicked.
ext_settings set panel-icon false
ext_call Hide >/dev/null
sleep 1
[[ "$(ev "Main.panel.statusArea['$uuid'] ? 'present' : 'absent'")" == absent ]] \
  || fail 'panel icon is in the top bar while the setting is off'
ext_settings set panel-icon true
sleep 1
icon=$(ev "(() => { const b = Main.panel.statusArea['$uuid']; if (!b) return 'absent'; const i = b.get_children().find(c => c.icon_name); return b.visible && i && i.icon_name === 'utilities-terminal-symbolic' ? 'ok' : 'odd'; })()")
[[ "$icon" == ok ]] || fail "panel icon did not appear as expected: $icon"
read -r icon_x icon_y <<<"$(ev "(() => { const b = Main.panel.statusArea['$uuid']; const [x, y] = b.get_transformed_position(); return [Math.round(x + b.width / 2), Math.round(y + b.height / 2)].join(' '); })()")"
ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $icon_x, $icon_y); 'hover icon'" >/dev/null
sleep 0.3
ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.PRESSED); 'press icon'" >/dev/null
sleep 0.2
ev 'global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_PRIMARY, imports.gi.Clutter.ButtonState.RELEASED); "release icon"' >/dev/null
sleep 3
shown=$(terminal_shown)
[[ "$shown" == "[true]" ]] || fail "clicking the panel icon did not show the terminal: $shown"

# The secondary click is the other half, and the two are easy to get wrong
# together: the shell opens a panel menu from a click gesture that claims the
# press on any button, which once left the primary click opening the menu.
# So both are measured, and the menu is read for the items it offers.
ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_SECONDARY, imports.gi.Clutter.ButtonState.PRESSED); 'press icon'" >/dev/null
sleep 0.2
ev 'global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.BUTTON_SECONDARY, imports.gi.Clutter.ButtonState.RELEASED); "release icon"' >/dev/null
sleep 1
menu=$(ev "(() => { const b = Main.panel.statusArea['$uuid']; return JSON.stringify([b.menu.isOpen, b.menu._getMenuItems().map(i => i.label ? i.label.text : '-')]); })()")
python3 - "$menu" <<'PY_MENU' || fail "the secondary click did not open the menu as expected: $menu"
import json, sys
is_open, labels = json.loads(sys.argv[1])
assert is_open, 'the menu stayed closed'
assert labels == ['Show', 'Preferences', 'About Ghostty'], labels
print('headless: the menu is the switch, the preferences and About Ghostty')
PY_MENU
[[ "$(terminal_shown)" == "[true]" ]] \
  || fail 'the secondary click hid the terminal instead of opening the menu'
# Clicked with the pointer rather than activated from here: what a click does
# to the menu around it is where this went wrong once.
click_at() { # x y button
  ev "global.__testPtr.notify_absolute_motion(imports.gi.GLib.get_monotonic_time(), $1, $2); 'move'" >/dev/null
  sleep 0.4
  ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.$3, imports.gi.Clutter.ButtonState.PRESSED); 'press'" >/dev/null
  sleep 0.2
  ev "global.__testPtr.notify_button(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.$3, imports.gi.Clutter.ButtonState.RELEASED); 'release'" >/dev/null
  sleep 1.5
}
click_menu_item() { # position in the panel menu, which has to be open
  local x y
  read -r x y <<<"$(ev "(() => { const i = Main.panel.statusArea['$uuid'].menu._getMenuItems()[$1]; const [x, y] = i.get_transformed_position(); return [Math.round(x + 30), Math.round(y + i.height / 2)].join(' '); })()")"
  click_at "$x" "$y" BUTTON_PRIMARY
}
switched=$(ev "String(Main.panel.statusArea['$uuid'].menu._getMenuItems()[0].state)")
click_menu_item 0
[[ "$switched" == true ]] || fail 'the switch was off with the terminal on screen'
sleep 2
[[ "$(terminal_shown)" == "[false]" ]] || fail 'the switch did not hide the terminal'
menu_open() { ev "String(Main.panel.statusArea['$uuid'].menu.isOpen)"; }
[[ "$(menu_open)" == false ]] || fail 'the switch left the menu open after hiding the terminal'
click_at "$icon_x" "$icon_y" BUTTON_SECONDARY
click_menu_item 0
sleep 2
[[ "$(terminal_shown)" == "[true]" ]] || fail 'the switch did not show the terminal'
[[ "$(menu_open)" == false ]] || fail 'the switch left the menu open on top of the terminal'
[[ "$(ev 'String(global.display.focus_window?.get_gtk_application_id())')" == is.abn.GhosttyQuickTerminal ]] \
  || fail 'showing the terminal from the menu left it without the keyboard'
# Opening the menu sets the switch, which must not count as flipping it: a
# terminal that is on screen without the focus has to be left without it.
ev "Main.panel.statusArea['$uuid'].menu._getMenuItems()[0].setToggleState(false); 'off'" >/dev/null
sleep 2
[[ "$(terminal_shown)" == "[false]" ]] || fail 'the switch did not hide the terminal again'
ext_call Show >/dev/null
sleep 2
ev "global.display.unset_input_focus(global.get_current_time()); Main.panel.statusArea['$uuid'].menu.open(); 'open'" >/dev/null
sleep 1
focused=$(ev 'String(global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").has_focus())')
[[ "$focused" == false ]] || fail 'opening the panel menu gave the terminal the focus'
ev "Main.panel.statusArea['$uuid'].menu.close(); 'closed'" >/dev/null
ext_call Show >/dev/null
sleep 2
sleep 1
ext_settings set panel-icon false
sleep 1
[[ "$(ev "Main.panel.statusArea['$uuid'] ? 'present' : 'absent'")" == absent ]] \
  || fail 'panel icon stayed in the top bar after the setting was turned off'
step 'the panel icon toggles on the primary click, opens its menu on the secondary and leaves cleanly'

# Keyboard resize steps the size setting, and only while the terminal has
# focus.
ext_settings set size 40
# Combinations the shell does not already own. <Super><Alt>Up and Down are
# shift-overview-up and down out of the box: binding those gets the overview
# as well, and the resize bindings are NORMAL mode only, so the next key goes
# nowhere.
ext_settings set size-inc "['<Control><Alt>bracketright']"
ext_settings set size-dec "['<Control><Alt>bracketleft']"
sleep 1
ev 'global.__testKbd = global.stage.get_context().get_backend().get_default_seat().create_virtual_device(imports.gi.Clutter.InputDeviceType.KEYBOARD_DEVICE); "kbd"' >/dev/null
press_combo() {
  for k in Control_L Alt_L "$1"; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.PRESSED); 'down $k'" >/dev/null
  done
  for k in "$1" Alt_L Control_L; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.RELEASED); 'up $k'" >/dev/null
  done
  sleep 1
  [[ "$(ev 'Main.overview.visible ? "overview" : "desktop"')" == desktop ]] \
    || fail "the $1 combination opened the overview, so the shell owns it"
}
press_ctrl() {
  for k in Control_L "$1"; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.PRESSED); 'down $k'" >/dev/null
  done
  for k in "$1" Control_L; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.RELEASED); 'up $k'" >/dev/null
  done
  sleep 1
}
ext_call Show >/dev/null
sleep 2
press_combo bracketright
grown=$(ext_settings get size)
[[ "$grown" == "45" ]] || fail "the grow shortcut expected size 45, got $grown"
press_combo bracketleft
press_combo bracketleft
shrunk=$(ext_settings get size)
[[ "$shrunk" == "35" ]] || fail "the shrink shortcut expected size 35, got $shrunk"
ext_call Hide >/dev/null
sleep 2
press_combo bracketright
hidden_size=$(ext_settings get size)
[[ "$hidden_size" == "35" ]] || fail "the shortcut resized a hidden terminal: $hidden_size"
ext_settings reset size-inc
ext_settings reset size-dec
ext_settings set size 40
step 'the resize shortcuts step the size only while focused'

# The appearance is a config file of its own, written by the extension and
# passed before the pinned one so that file still wins. A change has to reach
# the terminal that is already open: Ghostty reloads its files on SIGUSR2,
# while the command line stays as it was started with.
appearance_conf="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/ghostty-quick-terminal/appearance-$WAYLAND_DISPLAY.conf"
[[ -f "$appearance_conf" ]] || fail "no appearance file at $appearance_conf"
# The bar at the bottom is this extension's own choice of default. The other
# four lines are there for one reason: a window with no title bar has nowhere
# for GTK to put the new tab button, the open tabs button or the menu with
# the splits, and Ghostty binds no key to the overview either. Every other
# appearance key still defaults to silence.
# The shell is there too, behind the script that keeps the tab menu's
# variable from it, and is checked on its own further down.
default_lines=$(grep -vE '^(#|$|command = direct:)' "$appearance_conf" | sort || true)
wanted=$(printf '%s\n' 'gtk-titlebar-style = tabs' 'gtk-tabs-location = bottom' \
  "gtk-custom-css = ?${appearance_conf%.conf}.css" \
  'keybind = ctrl+shift+g=toggle_tab_overview' 'window-show-tab-bar = always' | sort)
[[ "$default_lines" == "$wanted" ]] \
  || fail "the default appearance file says something else: $default_lines"

# A dark theme and then a light one, on the terminal that is already open.
ext_call Show >/dev/null
sleep 3
ext_settings set theme "Builtin Dark"
sleep 3
gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
  --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/theme-dark.png" >/dev/null
dark=$(strip_luminance "$sandbox/theme-dark.png")
ext_settings set theme "Builtin Light"
sleep 3
gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
  --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/theme-light.png" >/dev/null
light=$(strip_luminance "$sandbox/theme-light.png")
grep -q '^theme = Builtin Light' "$appearance_conf" \
  || fail "the theme did not reach the file: $(cat "$appearance_conf")"
grep -q 'received SIGUSR2, reloading configuration' "$sandbox/shell.log" \
  || fail 'Ghostty was never asked to reload its configuration'
[[ "$light" -gt $((dark + 40)) ]] \
  || fail "the theme did not change the open terminal: dark $dark, light $light"
step "a theme change reaches the open terminal (luminance $dark then $light)"

ext_settings set tab-bar bottom
ext_settings set tab-bar-always true
ext_settings set override-opacity true
ext_settings set opacity 0.8
ext_settings set font-size 13
ext_settings set padding 8
ext_settings set cursor-style bar
ext_settings set cursor-blink off
ext_settings set confirm-close off
ext_settings set window-theme dark
ext_settings set theme-dark 'Builtin Dark'
ext_settings set tab-overview-shortcut 'ctrl+shift+g'
ext_settings set tab-bar-buttons true
sleep 2
python3 - "$(cat "$appearance_conf")" <<'PY_FILE' || fail "appearance file is wrong: $(cat "$appearance_conf")"
import sys
lines = [l for l in sys.argv[1].split('\n') if l and not l.startswith('#')]
for key in ('gtk-tabs-location = bottom', 'window-show-tab-bar = always',
            'background-opacity = 0.8', 'theme = light:Builtin Light,dark:Builtin Dark',
            'window-theme = dark', 'font-size = 13', 'window-padding-x = 8',
            'window-padding-y = 8', 'cursor-style = bar',
            'cursor-style-blink = false', 'confirm-close-surface = false',
            'keybind = ctrl+shift+g=toggle_tab_overview',
            'gtk-titlebar-style = tabs'):
    assert key in lines, (key, lines)
print('headless: every appearance setting is in the file')
PY_FILE

# The buttons are the only pointer route to a new tab and to the overview,
# and GTK only draws them when the tab bar stands in for the title bar.
# Turning them off has to take that line out again.
ext_settings set tab-bar-buttons false
sleep 2
! grep -q '^gtk-titlebar-style' "$appearance_conf" \
  || fail "the buttons stayed on: $(grep '^gtk-titlebar-style' "$appearance_conf")"
ext_settings set tab-bar-buttons true
sleep 2
grep -q '^gtk-titlebar-style = tabs' "$appearance_conf" \
  || fail "the buttons did not come back: $(cat "$appearance_conf")"
# A bar that is not drawn has nothing to hold them.
ext_settings set tab-bar hidden
sleep 2
! grep -q '^gtk-titlebar-style' "$appearance_conf" \
  || fail 'a hidden bar still asked for buttons'
ext_settings reset tab-bar
sleep 2
step 'the tab bar buttons come and go, and a hidden bar has none'

# What the bar brings along and a drop-down has no use for: the window
# controls and the main menu button, hidden through a CSS file of their own
# since Ghostty has no setting for either. Both default to hidden, so the
# file is there to begin with and asking for the buttons back removes it.
chrome_css="${appearance_conf%.conf}.css"
[[ -f "$chrome_css" ]] || fail "no CSS file at $chrome_css"
grep -q "^gtk-custom-css = ?$chrome_css\$" "$appearance_conf" \
  || fail "the appearance file does not point at the CSS: $(cat "$appearance_conf")"
css_body=$(cat "$chrome_css")
[[ "$css_body" == *windowcontrols* ]] || fail 'the CSS leaves the window controls'
[[ "$css_body" == *'box > menubutton'* ]] || fail 'the CSS leaves the main menu'
# The dropdown that opens the splits is a menu button too, inside
# `splitbutton`, and a selector reaching it would take the splits away.
[[ "$css_body" != *splitbutton* ]] || fail 'the CSS claims the splits dropdown'
ext_settings set tab-bar-window-controls true
ext_settings set tab-bar-menu true
sleep 2
[[ ! -f "$chrome_css" ]] || fail "the CSS file stayed: $(cat "$chrome_css")"
! grep -q '^gtk-custom-css' "$appearance_conf" \
  || fail "the appearance file still points at CSS: $(grep '^gtk-custom-css' "$appearance_conf")"
ext_settings reset tab-bar-window-controls
ext_settings reset tab-bar-menu
sleep 2
[[ -f "$chrome_css" ]] || fail 'the CSS file did not come back'
step 'the window controls and the main menu are hidden by a CSS file'

# A value that is not a plain combination writes no keybind at all: Ghostty
# would take the bad line as a warning in a log nobody reads.
ext_settings set tab-overview-shortcut 'ctrl+shift+g=quit'
sleep 2
! grep -q '^keybind' "$appearance_conf" \
  || fail "a bad combination reached the file: $(grep '^keybind' "$appearance_conf")"
ext_settings set tab-overview-shortcut 'ctrl+shift+g'
sleep 2
grep -q '^keybind = ctrl+shift+g=toggle_tab_overview' "$appearance_conf" \
  || fail "the overview keybind did not come back: $(cat "$appearance_conf")"
step 'a bad overview combination is kept out of the config'

# Up to here the overview shortcut was only ever read back out of the config
# file, which proves a line was written, not that a key opens a grid of tabs.
# Ghostty draws that overview inside its own window and tells the shell
# nothing about it, so pixels are the only witness.
#
# Keys had to reach the client for this, and they did not: a headless shell
# keeps Clutter's key focus on its own overview chrome, which takes every key
# before a Wayland client is offered one. Compositor keybindings still fire,
# which is why nothing here had noticed. Clearing it hands the keyboard to
# the focused window the way a real session does.
ext_call Show >/dev/null
sleep 3
ev 'global.stage.set_key_focus(null); "cleared"' >/dev/null
focused=$(ev 'global.display.focus_window ? global.display.focus_window.get_gtk_application_id() : "none"')
[[ "$focused" == "is.abn.GhosttyQuickTerminal" ]] \
  || fail "the terminal has no keyboard focus to press anything at: $focused"

press_shift_ctrl() {
  for k in Control_L Shift_L "$1"; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.PRESSED); 'down $k'" >/dev/null
  done
  for k in "$1" Shift_L Control_L; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.RELEASED); 'up $k'" >/dev/null
  done
  sleep 3
}
overview_shot() {
  gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
    --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/ov-$1.png" >/dev/null
  [[ -s "$sandbox/ov-$1.png" ]] || fail "no screenshot taken for $1"
}
# Share of sampled pixels that really differ. A bounding box would call a
# blinking cursor and a clock most of the screen.
changed_pct() {
  python3 - "$sandbox/ov-$1.png" "$sandbox/ov-$2.png" <<'PY'
import sys
import gi
gi.require_version('GdkPixbuf', '2.0')
from gi.repository import GdkPixbuf
a = GdkPixbuf.Pixbuf.new_from_file(sys.argv[1])
b = GdkPixbuf.Pixbuf.new_from_file(sys.argv[2])
if (a.get_width(), a.get_height()) != (b.get_width(), b.get_height()):
    raise SystemExit('the two screenshots are different sizes')
pa, pb = a.get_pixels(), b.get_pixels()
sa, sb = a.get_rowstride(), b.get_rowstride()
ca, cb = a.get_n_channels(), b.get_n_channels()
changed = count = 0
for y in range(0, a.get_height(), 4):
    for x in range(0, a.get_width(), 4):
        oa, ob = y * sa + x * ca, y * sb + x * cb
        if max(abs(pa[oa + i] - pb[ob + i]) for i in range(3)) > 12:
            changed += 1
        count += 1
print(round(1000 * changed / count))
PY
}

overview_shot bare
# Letters first: if typing does not show, a shortcut that does nothing cannot
# be told apart from a terminal that never heard it, and the rest is noise.
for _ in 1 2 3 4 5 6; do
  ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_w, imports.gi.Clutter.KeyState.PRESSED); 'd'" >/dev/null
  ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_w, imports.gi.Clutter.KeyState.RELEASED); 'u'" >/dev/null
done
sleep 3
overview_shot typed
typed_pm=$(changed_pct bare typed)
[[ "$typed_pm" -gt 0 ]] \
  || fail 'typing never reached the terminal, so no shortcut of its own can be measured'

# A second tab, so an overview has a grid to draw rather than one thumbnail.
press_shift_ctrl t
overview_shot before
# Then a combination Ghostty does nothing with, to size up the noise a
# cursor and a clock make on their own.
press_shift_ctrl F9
overview_shot control
control_pm=$(changed_pct before control)
press_shift_ctrl g
overview_shot after
after_pm=$(changed_pct before after)
[[ "$after_pm" -gt $((control_pm * 3)) && "$after_pm" -ge 10 ]] \
  || fail "the overview shortcut changed $((after_pm / 10)).$((after_pm % 10))% of the screen against $((control_pm / 10)).$((control_pm % 10))% for a combination that does nothing"

# Pressing it again is the obvious way to put the overview away and it is
# not one: Ghostty answers its keybinds on a terminal surface, and the open
# overview is not one, so the key falls through to GTK. That is what this
# guards. With `ctrl+shift+d`, the combination this used to default to, GTK
# answered with `Do you want to use GTK Inspector?` over the terminal.
press_shift_ctrl g
overview_shot again
[[ "$(changed_pct after again)" -le 10 ]] \
  || fail 'pressing the overview shortcut twice brought something else up, GTK'\''s inspector most likely'

# Escape is what closes it, which is the one thing a user has to be told.
ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_Escape, imports.gi.Clutter.KeyState.PRESSED); 'd'" >/dev/null
ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_Escape, imports.gi.Clutter.KeyState.RELEASED); 'u'" >/dev/null
sleep 3
overview_shot closed
closed_pm=$(changed_pct before closed)
[[ "$closed_pm" -lt $((after_pm / 2)) ]] \
  || fail "Escape did not close the overview: $closed_pm against $after_pm"
step 'the overview shortcut opens the tab grid, and Escape closes it'

# Restarting the terminal has to pass both files, appearance first.
pid=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid()')
kill "$pid"
sleep 2
ext_call Show >/dev/null
sleep 5
pid=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid()')
cmdline=$(tr '\0' '\n' < "/proc/$pid/cmdline")
python3 - "$cmdline" "$appearance_conf" <<'PY_FLAGS' || fail "config files are missing or misordered: $cmdline"
import sys
args = sys.argv[1].split('\n')
files = [a for a in args if a.startswith('--config-file=')]
assert len(files) == 2, files
# The appearance is optional, marked with a leading ?, because it lives in
# the runtime directory and the terminal has to start without it.
assert files[0] == f'--config-file=?{sys.argv[2]}', files
assert files[1].endswith('quick-terminal.conf'), files
print('headless: appearance file first, pinned file last')
PY_FLAGS
for key in tab-bar tab-bar-always override-opacity opacity theme theme-dark \
  window-theme font-size padding cursor-style cursor-blink confirm-close; do
  ext_settings reset "$key"
done
step 'appearance reaches Ghostty as its own config file'

# The tab menu is a replaced resource, which leaves its proof on the process:
# the environment names the overlay and the file it names is the menu. Read
# back from /proc rather than from the extension, so this is Ghostty's view
# of it and not ours.
overlay=$(tr '\0' '\n' < "/proc/$pid/environ" | sed -n 's/^G_RESOURCE_OVERLAYS=//p')
[[ -n "$overlay" ]] || fail 'Ghostty was launched with no resource overlay'
python3 - "$overlay" "$uuid" <<'PY_TABMENU' || fail "the tab menu overlay is not what it should be: $overlay"
import re, sys
resource, _, path = sys.argv[1].partition('=')
assert re.fullmatch(r'/com/mitchellh/ghostty/ui/[\d.]+/window\.ui', resource), resource
ui = open(path, encoding='utf-8').read()
# The element itself, counted open to close, since Ghostty's own menus carry
# the splits and the configuration and only this one is ours to judge.
start = ui.index('<menu id="tab_context_menu">')
depth = 0
for tag in re.finditer(r'<(/?)menu[\s>]', ui[start:]):
    depth += -1 if tag.group(1) else 1
    if depth == 0:
        menu = ui[start:start + tag.start()]
        break
else:
    raise AssertionError('the tab menu is never closed')
actions = re.findall(r'<attribute name="action">([^<]+)', menu)
assert actions[0] == 'win.prompt-context-tab-title', actions
assert actions[1:] == [
    'win.new-tab', 'win.close-tab', 'win.copy', 'win.paste',
    'win.toggle-command-palette', 'app.new-window-command',
], actions
# The one item that is not an action Ghostty has: a window running the
# command that opens these preferences.
command = re.search(r'<attribute name="target" type="as">([^<]+)', menu)
assert command, menu
assert command.group(1) == f"['-e','gnome-extensions','prefs','{sys.argv[2]}']", command.group(1)
assert 'translatable=' not in menu.replace(
    '<attribute name="label" translatable="yes">Change Tab Title', '', 1), menu
print('headless: the menu is Ghostty\u2019s item, the tab and clipboard ones, the palette and the preferences')
PY_TABMENU
step 'the tab menu is written into the process and carries the preferences command'

# A monitor setting naming an output that is not connected falls back to the
# Ghostty config instead of leaving the terminal unplaced.
ext_settings set monitor DP-99
sleep 2
rect=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return {rect:[r.x,r.y,r.width,r.height], monitor:w.get_monitor()}; })())')
python3 - "$rect" <<'PY_MON' || fail "unknown connector left the terminal unplaced: $rect"
import json, sys
d = json.loads(sys.argv[1])
assert d['monitor'] == 0, d
assert d['rect'][0] == 0 and d['rect'][2] == 1280, d
PY_MON
for value in focused primary pointer; do
  ext_settings set monitor "$value"
  sleep 1
  mon=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_monitor()')
  [[ "$mon" == "0" ]] || fail "monitor=$value placed the terminal on monitor $mon"
done
ext_settings reset monitor
step 'the monitor setting resolves and falls back'

# Maximized fills the work area and leaves the size and span alone, which is
# what puts the terminal back when it is turned off.
ext_settings set size 35
ext_settings set span 60
sleep 2
before=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.y, r.width, r.height]; })())')
ext_settings set maximize true
sleep 2
maxed=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); const a = Main.layoutManager.getWorkAreaForMonitor(w.get_monitor()); return [r.x===a.x && r.y===a.y && r.width===a.width && r.height===a.height, a.width, a.height]; })())')
[[ "$maxed" == "[true"* ]] || fail "maximize did not fill the work area: $maxed"
[[ "$(ext_settings get size)" == "35" && "$(ext_settings get span)" == "60" ]] \
  || fail "maximize overwrote the size or the span: $(ext_settings get size) $(ext_settings get span)"
ext_settings set maximize false
sleep 2
after=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.y, r.width, r.height]; })())')
[[ "$after" == "$before" ]] || fail "the terminal did not go back: $before then $after"
ext_settings set size 40
ext_settings reset span
step 'maximize fills the work area and goes back'

# Mutter hands a maximized window the whole work area and overrules
# move_resize_frame, so a window maximized behind the extension's back, which
# Ghostty's own config and keybinds can do, has to be taken back before it is
# placed. Half of 800 minus the panel is nowhere near a maximized window.
ext_call Show >/dev/null
sleep 2
win='global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal")'
ev "(() => { const w = $win; w.maximize(); return 'asked'; })()" >/dev/null
sleep 3
[[ "$(ev "JSON.stringify($win.is_maximized())")" == "True" || "$(ev "JSON.stringify($win.is_maximized())")" == "true" ]] \
  || fail 'the window did not maximize, so the step proves nothing'
ext_settings set size 50
sleep 3
state=$(ev "JSON.stringify((() => { const w = $win; const r = w.get_frame_rect(); const a = Main.layoutManager.getWorkAreaForMonitor(w.get_monitor()); return [w.is_maximized(), r.height, Math.round(a.height / 2)]; })())")
python3 - "$state" <<'PY2' || fail "a maximized window was not taken back: $state"
import json, sys
maxed, height, half = json.loads(sys.argv[1].lower())
assert maxed is False, f'still maximized: {height}'
assert abs(height - half) <= 2, f'height {height} is not half the work area {half}'
PY2
ext_settings set size 40
sleep 2
step 'a window maximized behind our back is taken back'

# The shortcut, which is the only way to reach maximize without opening the
# preferences, and like the resize ones it waits for a focused terminal.
ext_settings set toggle-maximize "['<Control><Alt>m']"
sleep 1
press_combo m
[[ "$(ext_settings get maximize)" == "true" ]] \
  || fail "the shortcut did not maximize: $(ext_settings get maximize)"
press_combo m
[[ "$(ext_settings get maximize)" == "false" ]] \
  || fail "the shortcut did not go back: $(ext_settings get maximize)"
ext_call Hide >/dev/null
sleep 2
press_combo m
[[ "$(ext_settings get maximize)" == "false" ]] \
  || fail 'the shortcut maximized a hidden terminal'
ext_settings reset toggle-maximize
ext_call Show >/dev/null
sleep 2
step 'the maximize shortcut needs a focused terminal'

# The shortcut that opens the terminal is the first thing anyone touches, and
# nothing here had ever pressed it. The default is what gets pressed, not a
# combination chosen to pass, because a default no keyboard can type is how
# this came to be looked at: the old one was `<Control>grave`, and a Spanish
# layout has masculine on that key and grave only as a dead key.
ext_settings reset toggle
sleep 1
ext_call Hide >/dev/null
sleep 2
press_ctrl Escape
sleep 2
opened=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$opened" == "(<true>,)" ]] \
  || fail "the default shortcut did not open the terminal: $opened"
press_ctrl Escape
sleep 2
closed=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$closed" == "(<false>,)" ]] \
  || fail "the default shortcut did not close the terminal: $closed"
ext_call Show >/dev/null
sleep 2
step 'the default shortcut opens and closes the terminal'

# Ghostty's menu is reached through the actions GTK publishes for the window,
# and the address comes off the window itself. If Mutter ever stops carrying
# it on Wayland the menu goes dead without a word, so the address is checked
# and then used.
gtk_addr=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); return [w.get_gtk_unique_bus_name(), w.get_gtk_window_object_path()]; })())')
read -r bus_name obj_path <<<"$(python3 -c 'import json,sys; a=json.loads(sys.argv[1]); print(a[0] or "", a[1] or "")' "$gtk_addr")"
[[ -n "$bus_name" && -n "$obj_path" ]]   || fail "the window does not say where its actions are: $gtk_addr"
actions=$(gdbus call --session --dest "$bus_name" --object-path "$obj_path"   --method org.gtk.Actions.List 2>&1)
python3 - "$actions" <<'PY_ACTIONS' || fail "the window is missing menu actions: $actions"
import ast, sys
published = set(ast.literal_eval(sys.argv[1].strip())[0])
wanted = {'new-tab', 'close-tab', 'copy', 'paste', 'about',
          'toggle-command-palette'}
assert wanted <= published, sorted(wanted - published)
print('headless: every menu action is published by the window')
PY_ACTIONS
step 'the window says where its actions are and has the ones the menus offer'

# Close Tab acts on the selected tab, so the clicked one has to become it
# first. Three tabs, the last one selected, and Close Tab picked from the menu
# of the first: the terminal that goes away says which tab was closed.
tab_ttys() {
  local child
  for child in $(pgrep -P "$1" || true); do
    readlink "/proc/$child/fd/0" 2>/dev/null | grep '^/dev/pts/' || true
    tab_ttys "$child"
  done
}
ext_call Show >/dev/null
ext_settings set size 80
sleep 2
tabs_pid=$(ev 'String(global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid())')
first_tty=$(tab_ttys "$tabs_pid" | sort -u)
[[ "$(wc -l <<<"$first_tty")" == 1 && -n "$first_tty" ]] || fail "expected one tab to start from, got: $first_tty"
for _ in 1 2; do
  gdbus call --session --dest "$bus_name" --object-path "$obj_path" \
    --method org.gtk.Actions.Activate 'new-tab' '[]' '{}' >/dev/null
  sleep 2
done
[[ "$(tab_ttys "$tabs_pid" | sort -u | wc -l)" == 3 ]] || fail 'the new tabs did not open'
bar_y=$(ev 'String((() => { const r = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_frame_rect(); return r.y + r.height - 22; })())')
click_at 250 "$bar_y" BUTTON_SECONDARY
gdbus call --session --dest org.gnome.Shell.Screenshot --object-path /org/gnome/Shell/Screenshot \
  --method org.gnome.Shell.Screenshot.Screenshot false false "$sandbox/tab-menu.png" >/dev/null
# The menu opens upwards from the pointer, and Close Tab is its third item.
click_at 320 $((bar_y - 189)) BUTTON_PRIMARY
sleep 1
left=$(tab_ttys "$tabs_pid" | sort -u)
[[ "$(wc -l <<<"$left")" == 2 ]] || fail "Close Tab did not close one tab (see build/headless/tab-menu.png): $left"
! grep -qx "$first_tty" <<<"$left" || fail 'Close Tab closed a tab other than the one clicked'
gdbus call --session --dest "$bus_name" --object-path "$obj_path" \
  --method org.gtk.Actions.Activate 'close-tab' "[<'other'>]" '{}' >/dev/null
sleep 1
ext_settings set size 40
sleep 1
step 'the tab menu acts on the tab that was clicked'

# A combination chosen in the preferences replaces the one Ghostty had, on the
# terminal that is already open, and resetting it brings that one back.
press_keys() {
  local k
  for k in "$@"; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.PRESSED); 'down'" >/dev/null
  done
  for k in "$@"; do
    ev "global.__testKbd.notify_keyval(imports.gi.GLib.get_monotonic_time(), imports.gi.Clutter.KEY_$k, imports.gi.Clutter.KeyState.RELEASED); 'up'" >/dev/null
  done
  sleep 2
}
tab_count() { tab_ttys "$tabs_pid" | sort -u | wc -l; }
ev "global.stage.set_key_focus(null); 'keys to the window'" >/dev/null
ext_call Show >/dev/null
[[ "$(tab_count)" == 1 ]] || fail "expected one tab before the keybinds, got $(tab_count)"
ext_settings set keybinds "{'new_tab': 'ctrl+shift+y'}"
sleep 2
press_keys Control_L Shift_L y
[[ "$(tab_count)" == 2 ]] || fail 'the chosen combination did not open a tab'
press_keys Control_L Shift_L t
[[ "$(tab_count)" == 2 ]] || fail 'the combination it replaced still opens a tab'
ext_settings reset keybinds
sleep 2
press_keys Control_L Shift_L t
[[ "$(tab_count)" == 3 ]] || fail 'resetting the keybind did not bring the old one back'
step 'a keybind from the preferences replaces the one Ghostty had'

# The variable behind the tab menu is for Ghostty and nobody after it.
has_overlay() { tr '\0' '\n' < "/proc/$1/environ" | grep -c '^G_RESOURCE_OVERLAYS=' || true; }
descendants() { local c; for c in $(pgrep -P "$1" || true); do echo "$c"; descendants "$c"; done; }
[[ "$(has_overlay "$tabs_pid")" == 1 ]] || fail 'Ghostty was launched without the tab menu'
for child in $(descendants "$tabs_pid"); do
  [[ "$(has_overlay "$child")" == 0 ]] \
    || fail "the tab menu variable reached $(tr '\0' ' ' < "/proc/$child/cmdline")"
done
step 'the tab menu variable does not reach the programs in the terminal'

# Another program under the same path, which is what an update is. The first
# is a script with no interface file inside, so there is no menu to add, and
# the real one put in its place has to be read again.
mkdir -p "$sandbox/bin"
printf '#!/bin/sh\nexec %s "$@"\n' "$(command -v ghostty)" > "$sandbox/bin/ghostty"
chmod +x "$sandbox/bin/ghostty"
relaunch() {
  kill "$(ev 'String(global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid())')"
  sleep 2
  ext_call Show >/dev/null
  sleep 5
  ev 'String(global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid())'
}
ext_settings set ghostty-command "$sandbox/bin/ghostty"
[[ "$(has_overlay "$(relaunch)")" == 0 ]] || fail 'a program with no interface file got the menu of another'
cp --remove-destination "$(realpath "$(command -v ghostty)")" "$sandbox/bin/ghostty"
[[ "$(has_overlay "$(relaunch)")" == 1 ]] || fail 'the Ghostty that took its place was not read again'
ext_settings reset ghostty-command
relaunch >/dev/null
step 'an updated Ghostty has its interface file read again'

# The resize shortcuts are bound by default, which only works because they
# are registered while the terminal has the focus and handed back when it
# loses it. Measured through the size, which is the only thing the keystroke
# can change.
ext_call Hide >/dev/null
sleep 2
ext_settings set size 40
press_ctrl Down
[[ "$(ext_settings get size)" == "40" ]] \
  || fail "the shortcut resized a hidden terminal: $(ext_settings get size)"
ext_call Show >/dev/null
sleep 3
# The harness drops from the top, so down is the way the free edge travels
# and therefore the way the terminal grows.
press_ctrl Down
grown=$(ext_settings get size)
[[ "$grown" == "45" ]] || fail "the shortcut did not grow a visible terminal: $grown"
press_ctrl Up
[[ "$(ext_settings get size)" == "40" ]] \
  || fail "the shortcut did not shrink it back: $(ext_settings get size)"
ext_call Hide >/dev/null
sleep 2
press_ctrl Down
[[ "$(ext_settings get size)" == "40" ]] \
  || fail "the shortcut was not handed back on hide: $(ext_settings get size)"
ext_call Show >/dev/null
sleep 3
ext_settings set size 40
# On screen but without the keyboard, the arrows are for whoever has it. The
# config written earlier hides the terminal then, so that is off for a moment.
ext_settings set autohide off
cat > "$sandbox/keys.js" <<'JS_KEYS'
import Gtk from 'gi://Gtk?version=4.0';

const app = new Gtk.Application({application_id: 'org.test.Keys'});
app.connect('activate', () => {
    const window = new Gtk.ApplicationWindow({application: app, title: 'keys'});
    const keys = new Gtk.EventControllerKey();
    keys.connect('key-pressed', (_keys, keyval, _code, state) => {
        print(Gtk.accelerator_name(keyval, state & Gtk.accelerator_get_default_mod_mask()));
        return true;
    });
    window.add_controller(keys);
    window.present();
});
app.run([]);
JS_KEYS
gjs -m "$sandbox/keys.js" > "$sandbox/keys.txt" 2>/dev/null &
keys_pid=$!
sleep 3
ev "global.stage.set_key_focus(null); global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_title()==='keys').activate(global.get_current_time()); 'activated'" >/dev/null
sleep 1
[[ "$(terminal_shown)" == "[true]" ]] || fail 'the terminal left the screen before the keys were pressed'
press_ctrl Down
grep -qx '<Control>Down' "$sandbox/keys.txt" \
  || fail "the focused window never got Ctrl+Down: $(tr '\n' ' ' < "$sandbox/keys.txt")"
[[ "$(ext_settings get size)" == "40" ]] || fail 'the shortcut resized a terminal without the focus'
kill $keys_pid
sleep 1
ext_call Show >/dev/null
sleep 2
ext_settings reset autohide
sleep 1
step 'the resize shortcuts come and go with the focus'

# The position override has to beat what Ghostty's own config said, which in
# this sandbox is the default top.
ext_settings set position left
sleep 2
placed=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.width]; })())')
[[ "$placed" == "[0,512]" ]] \
  || fail "the position override did not drop it on the left: $placed"
ext_settings reset position
sleep 2
back=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.width]; })())')
[[ "$back" == "[0,1280]" ]] \
  || fail "resetting the position did not return to the Ghostty config: $back"
step 'the position override beats the Ghostty config and gives it back'

# The Spanish catalogue has to survive packing: it is compiled by the packer,
# not kept in the tree, so a bundle without it is the failure to catch.
mo=$sandbox/data/gnome-shell/extensions/$uuid/locale/es/LC_MESSAGES/ghostty-quick-terminal.mo
[[ -s "$mo" ]] || fail "the Spanish catalogue is not in the installed bundle"
# Read into a variable rather than piped into grep. Under `pipefail` a
# `grep -q` closes the pipe on its first match, the writer dies of SIGPIPE,
# and the 141 comes back as the exit status of the whole pipeline: the step
# then fails on a catalogue that is perfectly fine, and only sometimes,
# depending on whether the writer finished first. 28 failures in 40 tries.
catalogue=$(msgunfmt "$mo")
grep -q '^msgid "Preferences"' <<<"$catalogue" \
  || fail "the installed catalogue does not carry the menu strings: $(grep -c '^msgid' <<<"$catalogue") messages"
step 'the Spanish catalogue is installed and compiled'

# Ghostty binds ctrl+enter to toggle_fullscreen and ctrl+shift+n to
# new_window, and neither can work on a window the shell places: the first
# is undone at placement, the second opens a window with no decoration that
# nothing then moves or closes. The pinned config unbinds both, so the keys
# reach whatever is running in the terminal instead.
pinned=$sandbox/data/gnome-shell/extensions/$uuid/quick-terminal.conf
[[ -s "$pinned" ]] || fail "no pinned config at $pinned"
# Asked of Ghostty through XDG_CONFIG_HOME rather than --config-file. That
# flag does not work on +list-keybinds: it exits 1 with no output at all for
# any file, even one holding a single comment, which makes "the binding is
# gone" impossible to tell from "nothing came back" and is exactly the false
# pass this step was written with the first time.
probe=$(mktemp -d)
mkdir -p "$probe/ghostty"
cp "$pinned" "$probe/ghostty/config"
stock=$(ghostty +list-keybinds) || fail 'ghostty +list-keybinds failed'
unbound=$(XDG_CONFIG_HOME="$probe" ghostty +list-keybinds) \
  || fail 'ghostty +list-keybinds failed with the pinned config'
rm -rf "$probe"
for combo in ctrl+enter ctrl+shift+n; do
  grep -q "^keybind = $combo=" <<<"$stock" \
    || fail "Ghostty no longer binds $combo, so there is nothing to unbind"
  ! grep -q "^keybind = $combo=" <<<"$unbound" \
    || fail "$combo is still bound: $(grep "^keybind = $combo=" <<<"$unbound")"
done
# The counts, so an empty answer cannot pass as two bindings removed.
before=$(grep -c '^keybind' <<<"$stock")
after=$(grep -c '^keybind' <<<"$unbound")
[[ "$before" -gt 0 && $((before - after)) -eq 2 ]] \
  || fail "the pinned config changed $((before - after)) bindings of $before, wanted 2"
# The Preferences item in the tab menu is a window running a command, and it
# goes away when the command does. `wait-after-command` would keep it, with
# no decoration and nothing that closes it, so the pinned file turns it off
# where a user's own config cannot reach. Asked both ways, since a key
# Ghostty had dropped would also answer nothing.
probe=$(mktemp -d)
mkdir -p "$probe/ghostty"
printf 'wait-after-command = true\n' > "$probe/ghostty/config"
grep -q '^wait-after-command = true' <<<"$(XDG_CONFIG_HOME="$probe" ghostty +show-config)" \
  || fail 'Ghostty no longer reports wait-after-command, so the check below proves nothing'
printf 'wait-after-command = true\nconfig-file = %s\n' "$pinned" > "$probe/ghostty/config"
# Counting none is the answer wanted here, and grep calls that a failure.
kept=$(grep -c '^wait-after-command = true' <<<"$(XDG_CONFIG_HOME="$probe" ghostty +show-config)" || true)
rm -rf "$probe"
[[ "$kept" -eq 0 ]] \
  || fail 'the pinned config no longer turns wait-after-command off'
step 'the pinned config hands the keys it cannot honour back to the terminal'

# A partial span covers part of the edge, where the alignment decides which
# part. The monitor is 1280 wide, so half of it is 640.
ext_settings set span 50
for pair in 'start 0' 'center 320' 'end 640'; do
  read -r alignment expected_x <<<"$pair"
  ext_settings set alignment "$alignment"
  sleep 2
  spanned=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.width]; })())')
  [[ "$spanned" == "[$expected_x,640]" ]] \
    || fail "span 50 aligned $alignment expected [$expected_x,640], got $spanned"
done
ext_settings reset span
ext_settings reset alignment
sleep 2
full=$(ev 'JSON.stringify((() => { const w = global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal"); const r = w.get_frame_rect(); return [r.x, r.width]; })())')
[[ "$full" == "[0,1280]" ]] || fail "the default span is not the full width any more: $full"
step 'a partial span is aligned on its edge'

# The preferences run in their own process, so a broken import or a widget
# API that is not there only shows up when they are opened for real. The
# host is normally activated by the bus; starting it here keeps its log,
# where a failed load is reported, out of the terminal.
gjs -m /usr/share/gnome-shell/org.gnome.Shell.Extensions > "$sandbox/prefs.log" 2>&1 &
prefs_pid=$!
trap 'kill $prefs_pid $keyboard_pid $shell_pid 2>/dev/null; wait $prefs_pid $keyboard_pid $shell_pid 2>/dev/null' EXIT
for _ in $(seq 15); do
  sleep 1
  owner=$(gdbus call --session --dest org.freedesktop.DBus --object-path /org/freedesktop/DBus \
    --method org.freedesktop.DBus.NameHasOwner org.gnome.Shell.Extensions 2>/dev/null || true)
  if [[ "$owner" == *true* ]]; then
    break
  fi
done
gdbus call --session --dest org.gnome.Shell.Extensions \
  --object-path /org/gnome/Shell/Extensions \
  --method org.gnome.Shell.Extensions.OpenExtensionPrefs "$uuid" '' '{}' >/dev/null
# The dialog is an Adw.PreferencesWindow with no GtkApplication behind it,
# so there is no application id to match on: the title is the extension name.
prefs_name=$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["name"])' \
  "$sandbox/data/gnome-shell/extensions/$uuid/metadata.json")
prefs_window='[]'
for _ in $(seq 20); do
  sleep 1
  prefs_window=$(ev "JSON.stringify(global.get_window_actors().map(a=>a.meta_window).map(w=>w.get_title()).filter(t=>t===\"$prefs_name\"))")
  [[ "$prefs_window" == '[]' ]] || break
done
if [[ "$prefs_window" == '[]' ]]; then
  ev 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window).map(w=>[w.get_title(),w.get_gtk_application_id(),w.get_wm_class()]))' >&2 || true
  sed -n '1,30p' "$sandbox/prefs.log" >&2
  fail 'the preferences window never appeared'
fi
# A dialog that throws while building still opens, showing an error page
# instead of the rows, and says so in the log.
if grep -q 'Failed to open preferences' "$sandbox/prefs.log"; then
  fail "the preferences failed to load: $(grep -m1 -A4 'Failed to open preferences' "$sandbox/prefs.log")"
fi
# Reaching the rows means the conflict scan over the GSettings schemas ran:
# the shortcut rows are built with it.
if grep -qE 'JS ERROR|shortcutConflicts|desktopShortcuts' "$sandbox/prefs.log"; then
  fail "the preferences logged an error: $(grep -m1 -E 'JS ERROR|shortcutConflicts|desktopShortcuts' "$sandbox/prefs.log")"
fi
step 'the preferences open and build their rows'

# The terminal is kept above other windows, so without help it covers the
# preferences opened to change it, and focusing them trips autohide.
qt_find='global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal")'
prefs_find="global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_title()===\"$prefs_name\")"
prefs_on_top() {
  ev "(() => { const t = $qt_find, p = $prefs_find; const order = global.display.sort_windows_by_stacking([t, p]); return String(order[1] === p && p.above); })()"
}
ext_settings set autohide on
ext_call Show >/dev/null
sleep 2
[[ "$(prefs_on_top)" == *true* ]] || fail 'the terminal covers the preferences'
ev "$qt_find.activate(global.get_current_time()); 'activated'" >/dev/null
sleep 1
[[ "$(prefs_on_top)" == *true* ]] || fail 'raising the terminal covers the preferences'
ev "$prefs_find.activate(global.get_current_time()); 'activated'" >/dev/null
sleep 2
focused=$(ev 'global.display.focus_window?.get_title()')
[[ "$focused" == *"$prefs_name"* ]] || fail "the preferences did not take the focus: $focused"
shown=$(terminal_shown)
[[ "$shown" == "[true]" ]] || fail "focusing the preferences hid the terminal: $shown"
ext_call Hide >/dev/null
sleep 2
above=$(ev "String($prefs_find.above)")
[[ "$above" == *false* ]] || fail 'the preferences stay above other windows with the terminal hidden'
ext_settings reset autohide
ext_call Show >/dev/null
sleep 2
step 'the preferences stay above the terminal and do not trip autohide'
kill $prefs_pid 2>/dev/null
wait $prefs_pid 2>/dev/null || true
trap 'kill $keyboard_pid $shell_pid 2>/dev/null; wait $keyboard_pid $shell_pid 2>/dev/null' EXIT
sleep 2

# A missing Ghostty must be logged, not thrown. End the running terminal
# first so the next toggle has to launch.
pid=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid()')
kill "$pid"
sleep 2
ext_settings set ghostty-command /nonexistent/ghostty
sleep 1
ext_call Toggle >/dev/null
sleep 1
grep -q 'could not launch Ghostty' "$sandbox/shell.log" || fail 'missing Ghostty was not reported'
visible=$(gdbus call --session --dest org.gnome.Shell --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method org.freedesktop.DBus.Properties.Get is.abn.GhosttyQuickTerminal Visible)
[[ "$visible" == "(<false>,)" ]] || fail "Visible is $visible after a failed launch"
ext_settings reset ghostty-command
step 'missing Ghostty is reported and recovers'

# Disabling outside a lock ends a hidden terminal without showing it again.
ext_call Toggle >/dev/null
sleep 5
ext_call Hide >/dev/null
sleep 1
mutter=$(terminal_mutter_state)
[[ "$mutter" == "[[true,false]]" ]] || fail "terminal not hidden before disable: $mutter"
pid=$(ev 'global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").get_pid()')
ev 'globalThis.qtShownOnDisable = 0; global.get_window_actors().map(a=>a.meta_window).find(w=>w.get_gtk_application_id()==="is.abn.GhosttyQuickTerminal").connect("shown", () => globalThis.qtShownOnDisable++); "armed"' >/dev/null
gnome-extensions disable "$uuid"
sleep 2
left=$(ev 'JSON.stringify(global.get_window_actors().map(a=>a.meta_window.get_gtk_application_id()))')
[[ "$left" != *GhosttyQuickTerminal* ]] || fail "window survived disable: $left"
if kill -0 "$pid" 2>/dev/null; then fail "Ghostty $pid survived disable"; fi
[[ "$(ev 'globalThis.qtShownOnDisable')" == 0 ]] || fail 'hidden terminal was shown again during disable'
step 'disable ended the hidden terminal without showing it'

# Same reason as the catalogue step, and this one mattered more: a SIGPIPE
# here comes back as a false `if`, so a session full of extension errors
# would have gone through as a clean one.
errors=$(grep -A3 -E 'JS ERROR|Gjs-CRITICAL|Shell-CRITICAL' "$sandbox/shell.log" || true)
if grep -qE "$uuid|GhosttyQuickTerminal" <<<"$errors"; then
  grep -B2 -A6 -E "$uuid|GhosttyQuickTerminal" <<<"$errors" >&2
  fail 'shell log has errors from the extension'
fi
# Mutter's own assertion on an unbalanced uninhibit names no extension.
if grep -q 'mapped_inhibit_count' "$sandbox/shell.log"; then
  grep 'mapped_inhibit_count' "$sandbox/shell.log" | head -5 >&2
  fail 'unbalanced mapped inhibit'
fi
step 'no extension errors in the shell log'
printf 'headless: ok\n'
