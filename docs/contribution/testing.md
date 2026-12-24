---
type: Guide
title: Testing
description: Unit tests for pure modules and the headless integration harness.
status: draft
---

# Testing

## Unit tests

```sh
make test
```

Runs `tests/run.js` under `gjs`. It covers the pure modules: geometry
(including drag-handle rectangles and pointer/frame size percentages),
Ghostty config parsing, monitor resolution, the appearance file, the
overrides applied on top of the Ghostty config, how an output is named,
the window action list and shortcut conflict matching. Add a case there whenever those modules change.

`lib/desktopShortcuts.js` reads real GSettings, so it is not in that suite.
It needs nothing from the shell, though, so it can be exercised straight
from `gjs` against the schemas on the machine.

## Headless integration

```sh
make test/headless
```

Boots an isolated GNOME Shell in headless mode on a private session bus,
with its own config, data and cache directories so nothing touches your
session. It installs the built extension there, enables it, calls the D-Bus
`Toggle` method, checks that a Ghostty window owned by the extension sits at
the expected rectangle, hides and shows it again, checking each time that
Mutter itself reports the window hidden, then showing and focused, switches
workspaces and locks the screen to check visibility is preserved, also with a
second window in the terminal's process, both visible and hidden with the
other window minimised, verifies focus restoration never switches workspaces,
drags the open edge and triggers a window-manager resize to check `size`
persists across hide and show, changes the Ghostty config
and checks the terminal moved, turns autohide on and checks that `wl-copy`
completes without hiding the terminal while another window does hide it,
turns the panel icon on and clicks it with a virtual pointer, presses the
resize shortcuts with a virtual keyboard and checks a hidden terminal is
left alone, changes the theme of the terminal that is already open and reads
the luminance of its strip to see the reload reached it, reads the config
files off the running Ghostty process to see the appearance comes before the
pinned file, presses the tab overview shortcut at Ghostty itself and measures
the screen to see the grid of tabs open and Escape close it, points the
monitor setting at an
output that is not connected, narrows the terminal to half its edge and
checks each alignment puts it where it belongs, maximizes it and checks the
size and span it goes back to were never touched, maximizes the window
behind the extension's back and checks it is taken back, drives the maximize
shortcut, presses the default toggle shortcut to see the terminal come and
go, clicks the panel icon with both buttons to see the primary one
toggles the terminal and the secondary opens the menu with its items,
clicks the switch in it,
asks the window where its actions are and calls `org.gtk.Actions`
there to see the ones the menus offer are published, closes a tab from its
own menu with another one selected to see the clicked one go, changes a keybind
and presses both the new and the old combination, looks for the tab menu's
environment variable in the processes of the terminal, puts another Ghostty in
the place of the first to see it read again, presses the
resize shortcuts bound by default with the terminal hidden, shown and
hidden again, and with another window focused, to see they are only registered
while it has the focus,
overrides the position and checks it beats the Ghostty config and gives it
back, checks the Spanish catalogue survived packing, opens the preferences in
their own process to catch an import or widget API that is not there, checks
they stay above the terminal when it is raised and do not trip autohide,
points the command at a missing binary and
checks the failure is logged rather than thrown, and finally disables the
extension with the terminal hidden and checks the terminal went with it
without being shown again. A screenshot lands under `build/headless/`.

The private environment is exported before the session bus starts. That
matters: services the bus activates, dconf above all, inherit it, and
without it sandbox writes would land in your real profile.

The harness needs `dbus-run-session`, a GPU render node, Ghostty and
`wl-clipboard` on the path. The headless seat has no keyboard, so the harness
opens a Mutter RemoteDesktop session with a virtual keyboard for the run;
without one `wl-copy` cannot take focus. It runs the shell with `--unsafe-mode` so the test can evaluate
JavaScript inside it; that flag is never used for the real session.

The preferences host, `org.gnome.Shell.Extensions`, is started by the
harness rather than left to bus activation, so that a failure to build the
window is caught in its log instead of scrolling past in the terminal. Its
window has no GtkApplication behind it and therefore no application id, so
the harness looks for it by title.

## Manual check in your session

After `make install`, log out and back in, enable the extension and watch
the shell log while toggling:

```sh
journalctl --user -f -o cat /usr/bin/gnome-shell
```
