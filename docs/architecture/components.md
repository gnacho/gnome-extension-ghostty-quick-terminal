---
type: Reference
title: Components
description: The modules that make up the extension and what each one owns.
status: draft
---

# Components

All code lives under `src/`. Pure modules have no GNOME imports and are
covered by unit tests run with `gjs`.

| Module | Owns |
|--------|------|
| `extension.js` | Enable and disable, keybinding, wiring of the parts below |
| `lib/appearance.js` | Turning the tab bar, opacity and theme settings into Ghostty configuration text. Pure. |
| `lib/extraArgs.js` | The extra arguments as one line of text and back. GLib only. |
| `lib/geometry.js` | Target rectangle, off-screen offset and open-edge handle math from work area, position and size. Pure. |
| `lib/ghosttyConfig.js` | Parsing `ghostty +show-config` output into the quick-terminal settings. Pure. |
| `lib/ghostty.js` | Launching Ghostty, loading its config, watching the config directory |
| `lib/keybinds.js` | The Ghostty keybinds the preferences offer, the spelling of a combination, and the config lines for the ones that were changed. Pure. |
| `lib/monitors.js` | Resolving the monitor setting against the shell's monitors and the Ghostty config, with a fallback when a named output is gone. Pure. |
| `lib/prefsWindow.js` | Keeps the preferences above the terminal while it is on screen |
| `lib/panelIcon.js` | The optional top bar button that toggles the terminal |
| `lib/resizeHandle.js` | The invisible open-edge drag strip and pointer pan gesture for live resizing |
| `lib/shellWrapper.js` | The script that keeps the tab menu's environment variable from the shell Ghostty runs. Pure. |
| `lib/tabMenu.js` | Inserting the window actions into the interface file Ghostty builds its tab menu from, and the value the resource overlay takes. Pure. |
| `lib/terminal.js` | The window state machine: adopt, place, resize, show, hide, toggle, autohide |
| `lib/wlclipboard.js` | Recognising `wl-copy` and `wl-paste` surfaces by title and process command line |
| `lib/dbus.js` | The `Toggle`, `Show`, `Hide` and `ReloadConfig` D-Bus methods |
| `lib/shortcutConflicts.js` | Matching an accelerator against the actions that already answer to it, and the wording shown when one does. Pure. |
| `lib/desktopShortcuts.js` | Reading the shortcuts GNOME and the settings panel have bound, out of the GSettings schemas. Gio and Gtk only, so it also runs outside the shell. |
| `prefs.js` | The preferences window |
| `schemas/` | The GSettings schema |
| `quick-terminal.conf` | Ghostty keys pinned for the drop-down, passed with `--config-file` |

## Verification

`tests/` holds unit tests for the pure modules. `test/headless/` holds an
integration harness that boots an isolated headless GNOME Shell on a private
session bus, installs the built extension, drives it over D-Bus and checks
the window geometry. See the [testing guide](../contribution/testing.md).
