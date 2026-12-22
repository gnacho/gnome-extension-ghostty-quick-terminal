---
type: Guide
title: Configuration
description: Which settings live in Ghostty's config and which live in the extension.
status: draft
---

# Configuration

Settings are split by who defines them. Ghostty's own quick-terminal keys
are read from Ghostty. The extension only adds what Ghostty lacks. See the
[decision record](../adr/0003-ghostty-config-is-the-source-of-truth.md).

## In the Ghostty config

Put these in your Ghostty config, for example `~/.config/ghostty/config`.
Changes are picked up when the file is saved.

| Key | Values | Effect |
|-----|--------|--------|
| `quick-terminal-position` | `top`, `bottom`, `left`, `right`, `center` | Which edge the terminal slides in from |
| `quick-terminal-autohide` | `true`, `false` | Hide when focus moves elsewhere. Clipboard tools such as `wl-copy` do not count |
| `quick-terminal-animation-duration` | seconds, `0` disables | Slide duration |
| `quick-terminal-screen` | `mouse` for the monitor under the pointer, anything else for the primary monitor | Which monitor, unless the extension's Monitor setting names one |

Everything else in the Ghostty config applies as usual: font, theme,
shell integration, keybinds inside the terminal. The extension's preferences
window links to the Ghostty configuration reference for these keys rather
than duplicating them as settings.

Do not bind `toggle_quick_terminal` with a `global:` prefix in Ghostty. On
GNOME that action does nothing, and the global shortcut would compete with
the extension's binding.

## In the extension

Open the preferences with `gnome-extensions prefs ghostty-quick-terminal@abn.is`
or from the Extensions app.

| Setting | Default | Effect |
|---------|---------|--------|
| Toggle shortcut | Control and grave | Shows, focuses or hides the terminal |
| Grow and shrink shortcuts | none | Resize the focused terminal by 5 percent along its drop axis. Unset by default: while a combination is bound the shell keeps it for itself, so applications stop seeing it |
| Monitor | From the Ghostty config | Which screen the terminal drops on. Beyond what `quick-terminal-screen` offers, it can follow the focused window or stay on one output picked by connector name |
| Size | 40 percent | Height for top and bottom, width for left and right, both for center. Percentages are of the work area, the screen minus the top bar and anything else reserved, so a maximized terminal does not cover the top bar either. Dragging the open edge or resizing via the window manager updates it |
| Span | 100 percent | How much of the other axis the terminal covers: width for top and bottom, height for left and right. Full width across an ultrawide is a long way for the eyes to travel, and Ghostty has no setting of its own for this. A centered terminal is sized on both axes by Size, so Span does not apply to it |
| Alignment | Center | Where a terminal narrower than the work area sits along its edge. Start is left for top and bottom, top for left and right. Resizing the window sideways updates Span, and Alignment then decides where the narrower window sits |
| Maximize | Off | Fills the work area for as long as it is on, as a switch and as a shortcut of its own. Size and Span keep their values, so turning it off puts the terminal back where it was, and the three rows are greyed out while it is on. The resize shortcuts do nothing either and the drag handle on the open edge goes away, since there is nothing left to resize |
| Tab bar | hidden | Shows Ghostty's tab bar at the bottom of the drop-down. Top tabs are not offered: Ghostty draws them in the title bar, which this window has not |
| Background opacity | off, 0.95 | Makes the drop-down translucent without touching `background-opacity` in the Ghostty config |
| Theme | from the Ghostty config | A Ghostty theme for the quick terminal only. Use a name from `ghostty +list-themes`, capitals included; a name Ghostty does not know is ignored and the terminal still opens |
| Panel icon | off | Adds a terminal button to the top bar that toggles the drop-down with the pointer |
| Ghostty command | `ghostty` | The binary to launch |
| Extra arguments | none | Appended to the Ghostty command line |

### Shortcuts GNOME already answers to

A combination the desktop already uses runs its own action, and whichever
side the shell hands it to, the other one stops working. `<Super><Alt>Up`
and `<Super><Alt>Down`, for instance, open the overview out of the box.

Setting a shortcut here therefore checks what is already bound, in the
window manager, shell, Mutter and media-keys schemas and in the custom
shortcuts from the settings panel, and names the action that holds it. Doing
it anyway is offered, since only you know which of the two you would rather
keep, and the row keeps a warning next to a combination that is taken.

The check reads the GSettings schemas, which is all the preferences can see
from outside the shell. A shortcut an application grabs for itself, rather
than registering it with GNOME, is not in there and cannot be reported.
Neither is one held by another extension, which keeps its shortcuts in a
schema of its own: ddterm, for one, answers to `<Control>Escape` without the
desktop knowing.

Tab bar, opacity and theme reach Ghostty in a config file the extension
writes, and a change to any of them applies to the terminal that is already
open: the file is rewritten and Ghostty is asked to read its configuration
again. Your own `quick-terminal.conf` still overrides all three, since it is
loaded last. See the decision records on the
[precedence](../adr/0008-appearance-overrides-on-the-command-line.md) and on
the [file](../adr/0009-appearance-in-a-generated-config-file.md).

## From the command line

The extension exports a D-Bus interface on the shell bus name for scripts
and other keybinding tools:

```sh
gdbus call --session --dest org.gnome.Shell \
  --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method is.abn.GhosttyQuickTerminal.Toggle
```

`Show`, `Hide` and `ReloadConfig` are available the same way.
