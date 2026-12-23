---
type: Reference
title: Approach
description: How the extension turns a Ghostty window into a drop-down terminal on GNOME Wayland.
status: draft
---

# Approach

The extension plays the part of the layer shell that Mutter does not offer.
Ghostty stays a normal application; the shell decides where its window goes
and when it is visible.

## Lifecycle

1. On enable the extension registers the toggle keybinding, exports a small
   D-Bus interface, loads the quick-terminal keys from Ghostty's config and
   starts watching the config directory.
2. The first toggle launches Ghostty as a plain subprocess with
   single-instance mode off and a private application id. Decorations,
   saved window state and quitting after the last window are pinned in a
   small config file the extension ships and passes with `--config-file`.
   Ghostty applies such imports after command line flags, so the pin holds
   even when the user's own drop-ins say otherwise.
3. When Mutter reports a window whose pid is that process, the extension hides
   it from the window list, sticks it to all workspaces, keeps it above,
   places it according to position and size, and slides it in.
4. A further toggle slides it out and hides it, or focuses it when it is
   visible but not focused.
5. Closing the terminal from inside ends the process. The next toggle
   launches a fresh one. If the process outlives its last window, the next
   toggle replaces it.

## Placement

The target rectangle comes from the work area of the chosen monitor, the
position from Ghostty's config and the size fraction from the extension
settings. Wayland clients own their size, so after asking Mutter to move and
resize the frame the extension keeps re-applying the geometry until the
frame matches, then stops listening.

Because the quick terminal runs without window decorations, `ResizeHandle`
places a thin reactive Clutter actor in `global.window_group` directly above
the terminal actor along its open edge, using a primary-button pan gesture
and stage grab to resize the frame live while pointer drags cross other
windows. Releasing the drag, or finishing a window-manager resize through
`grab-op-end`, writes the resulting percentage back to the extension `size`
setting so the new extent persists across toggles and locks.

## Visibility

Showing lifts the window's mapped-state inhibit, so Mutter shows the window
and its actor again, activates the window, and eases the actor's translation
from off-screen to zero. Hiding eases it back off-screen and then inhibits
the window's mapped state, which Mutter handles much like minimising: the
window stops showing on its workspace, its actor is hidden and stays hidden,
and it cannot take focus. Unlike minimising, transient dialogs of the window
are not hidden with it. The rest of the shell and other extensions read that
state, so a hidden
terminal does not count as a window on screen, for instance for a panel that
changes its look while a window touches it. Nothing is minimised: Mutter
refuses to minimise a window that is hidden from the window list, and lifting
that for the call flips `skip-taskbar`, which makes the overview rebuild its
window list and can reach objects the overview has already disposed.
`skip-taskbar` is set once, at adoption, and never touched again. Focus
returns to the window on the active workspace that had it before the terminal
was shown, or to the most recent eligible window on that workspace, clearing
input focus when none exists so hiding never switches workspaces. Both
directions use Clutter transitions on the actor, so nothing runs when no
animation is in flight. See [0004](../adr/0004-hide-by-hiding-the-actor.md)
and [0008](../adr/0008-hide-by-inhibiting-the-mapped-state.md).

Mutter will not focus a hidden window. Until it applies the hide, the
extension moves focus away if it lands on the terminal.

The workspace switch animation builds clones of window actors on all
workspaces and shows each clone only while its window is showing, so the
hidden terminal's clone would stay hidden. A clone overrides the source
actor's own visibility, transform and opacity, so hiding only the actor was
not enough, and degenerate 0x0 clipping causes NaN calculations and corrupts
Mutter damage tracking. The extension hooks
`WorkspaceGroup._shouldShowWindow` to filter the hidden terminal out of
cloning entirely, so no clone is built, while letting it ride along
transitions when visible. See
[0006](../adr/0006-filter-hidden-terminal-from-workspace-animation.md).

## Focus

With `quick-terminal-autohide` on, the extension listens for focus changes
while the terminal is visible and hides it when focus moves to a window that
is neither the terminal nor one of its transients.

Clipboard tools are the exception. `wl-copy` and `wl-paste` map a surface
titled `wl-clipboard` to obtain a serial, take focus for an instant, and
unmap. When focus lands on such a window the extension reads the process
command line before deciding, and leaves the terminal in place if it is one
of those tools. A window kept above can also starve that surface of focus,
which leaves `wl-copy` hanging, so while the terminal is visible and above
the extension focuses `wl-clipboard` surfaces as they appear.

## Lock and disable

Disabling the extension normally ends the Ghostty process. When the shell
disables extensions because the screen locked, the process, its visibility and
its window id are kept across the lock. A hidden terminal, or a visible one
with `quick-terminal-autohide` enabled, stays hidden on lock and re-adopts as
hidden on unlock, and keeping the window id makes unlock re-adopt the quick
terminal rather than another window of the same Ghostty process, whether
parked visible or hidden.
