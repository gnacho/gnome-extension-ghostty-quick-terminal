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

The settings are spread over four pages. While the terminal is on screen the
preferences stay in front of it, and moving to them does not count as leaving
it, so a change can be watched as it is made even with autohide on.

### Terminal

| Setting | Default | Effect |
|---------|---------|--------|
| Position | From the Ghostty config | Edge the terminal drops from. Same five values as `quick-terminal-position`, which is where the default comes from |
| Monitor | From the Ghostty config | Which screen the terminal drops on. Beyond what `quick-terminal-screen` offers, it can follow the focused window or stay on one output picked by connector name |
| Size | 80 percent | Height for top and bottom, width for left and right, both for center. Percentages are of the work area, the screen minus the top bar and anything else reserved, so a maximized terminal does not cover the top bar either. Dragging the open edge or resizing via the window manager updates it |
| Span | 100 percent | How much of the other axis the terminal covers: width for top and bottom, height for left and right. Full width across an ultrawide is a long way for the eyes to travel, and Ghostty has no setting of its own for this. A centered terminal is sized on both axes by Size, so Span does not apply to it |
| Alignment | Center | Where a terminal narrower than the work area sits along its edge. Start is left for top and bottom, top for left and right. Resizing the window sideways updates Span, and Alignment then decides where the narrower window sits |
| Maximize | Off | Fills the work area for as long as it is on, as a switch and as a shortcut of its own. Size and Span keep their values, so turning it off puts the terminal back where it was, and the three rows are greyed out while it is on. The resize shortcuts do nothing either and the drag handle on the open edge goes away, since there is nothing left to resize |
| Hide when it loses focus | From the Ghostty config | Puts the terminal away as soon as another window takes the keyboard, overriding `quick-terminal-autohide` |
| Confirm before closing | From the Ghostty config | Asks before closing a tab or split with something still running in it |
| Animation duration | From the Ghostty config | Milliseconds to slide in and out. Zero drops it instantly and -1 takes `quick-terminal-animation-duration` from the Ghostty config |
| Panel icon | On | Adds a terminal button to the top bar. The primary button toggles the drop-down, the secondary one opens Ghostty's own menu |
| Extra arguments | none | Appended to the Ghostty command line. Quotes work as in a shell, and text with one left open is not saved |

### Tabs

| Setting | Default | Effect |
|---------|---------|--------|
| Tab bar | At the bottom | Where Ghostty draws the tab bar: at the top, at the bottom, or hidden, which leaves the tabs reachable through the tab overview and the keyboard. Left and right are missing because Ghostty has none: `gtk-tabs-location` takes top, bottom and hidden only |
| Tab bar with a single tab | On | Keeps the bar on screen before there is anything to switch to. Off brings it in as soon as there are two tabs, which on a window with no title bar means the buttons for a new tab and for the overview are not there until something has already opened a second one. Greyed out only while the bar is hidden: where the bar sits and whether it shows are two different Ghostty settings |
| Buttons in the tab bar | On | GTK keeps the new tab button, the View Open Tabs button and the main menu with the four splits inside the title bar, and a drop-down has no title bar, so the tab bar is drawn as the title bar instead and they come with it. Off leaves no button for any of them anywhere, and the pointer cannot reach a new tab, a split or the overview at all. The window controls share that box and come along |
| Window controls in the tab bar | Off | Minimise and close, which GTK brings along once the bar stands in for the title bar. A drop-down cannot be minimised in any useful way and the key that opened it closes it again, so they are hidden by default. Greyed out while the bar carries no buttons |
| Main menu button in the tab bar | Off | Ghostty's main menu button. Everything in that menu is also in the one a right click on the terminal itself opens, the four splits and the Ghostty config included, so it is hidden by default. The new tab button keeps its own dropdown for the splits either way. Greyed out while the bar carries no buttons |
| Window actions on the tab menu | On | A secondary click on a tab offers one item, `Change Tab Title`. This adds a new tab, closing the tab, copy, paste, the command palette and these preferences to it, which on a drop-down puts them where the pointer already is. The click selects the tab it lands on, since that is the one closing, copying and pasting act on. Ghostty draws that menu in its own process, so the extension reads the interface file the window is built from out of the installed Ghostty, inserts the items and launches it with the result: that needs GLib's `gresource`, and without it the menu stays as Ghostty ships it. Takes effect the next time the terminal starts, since a replaced resource is read once, when the process starts. The splits are left out because the button beside the new tab one already opens all four |

### Appearance

| Setting | Default | Effect |
|---------|---------|--------|
| Theme | from the Ghostty config | A Ghostty theme for the quick terminal only, picked from a searchable list of every theme Ghostty ships, 819 of them here. The ones Ghostty signs itself come first, then a short group of widely used ones, and the rest stays alphabetical. A list is offered rather than a name to type because Ghostty ignores a theme it does not know without saying so, which made a typo look like a setting that did nothing |
| Dark theme | from the Ghostty config | Filled in alongside the theme above, the two become Ghostty's `light:a,dark:b` and the terminal follows the system light and dark preference. Left empty, the theme above is used for both |
| Window theme | From the Ghostty config | Which theme the window itself follows: the background colour, the system, or one of the two outright |
| Background opacity | off, 0.95 | Makes the drop-down translucent without touching `background-opacity` in the Ghostty config. The slider runs from barely visible to opaque |
| Font size | From the Ghostty config | Points. Zero leaves `font-size` alone |
| Window padding | From the Ghostty config | Pixels between the text and the window edge, on both axes. Minus one leaves `window-padding-x` and `window-padding-y` alone |
| Cursor | From the Ghostty config | Block, bar, underline or hollow block |
| Cursor blink | From the Ghostty config | On or off. The Ghostty config also leaves it to whatever is running in the terminal, which is why there are three values rather than a switch |

### Shortcuts

| Setting | Default | Effect |
|---------|---------|--------|
| Toggle shortcut | `Ctrl+Escape` | Shows, focuses or hides the terminal. The key next to the 1 is the usual choice for a drop-down, and it is not a choice this can make: it is grave on an American keyboard and masculine on a Spanish one, where grave exists only as a dead key no shortcut can use. Escape is on every layout, and of the combinations it makes GNOME leaves this one alone, taking Alt+Escape, Ctrl+Alt+Escape and Super+Shift+Escape instead |

Maximizing has a shortcut on this page too, unset by default.

The rows under it, for tabs, splits and text, are the keybinds Ghostty itself
answers to. They show what your Ghostty config gives each action until you
change one. A combination is captured by pressing it and replaces the ones the
action had, Backspace leaves the action with none, and the arrow at the end of
the row puts back what it had. All of it is written to the config file only
the quick terminal reads, so your other Ghostty windows keep their keys. A row
names whatever already holds a combination, whether that is the shell, which
hears it before the terminal does, or another Ghostty action, which gives it
up.

Tab overview is `Ctrl+Shift+G`, one the extension brings: Ghostty leaves the
overview unbound and draws its button in a title bar this window has not, so
there is otherwise no way to it. Escape closes it again. Ghostty answers its
keybinds on a terminal surface, and the overview is not one, so pressing the
combination a second time does nothing.

`Ctrl+Down` and `Ctrl+Up` resize the focused terminal by 5 percent along its
drop axis, and have no row here. The arrow points the way the free edge
travels when dropping from the top. The shell can only take a combination
from every application at once, so the two are registered while the terminal
has the keyboard and given back the moment it loses it. Until then they do not
reach whatever is running inside it, which matters for a TUI that uses them. The
keys behind them, `size-inc` and `size-dec`, can still be set directly, for
instance to swap them for a terminal that drops from the bottom.

The binary to launch is a setting too, `ghostty-command`, but not a row: a
settings dialog is not where you go looking for a path, and the handful of
people who need another binary can set the key directly.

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
schema of its own: ddterm, for one, answers to `F12` out of the box without
the desktop knowing, in `org.gnome.shell.extensions.ddterm`.

A combination is set by pressing it in a dialog, where Escape and Backspace
do a second job: on their own they cancel and clear, and with a modifier
they are combinations like any other. `Ctrl+Escape` can therefore be set,
which is what the default is.

## The two menus

A secondary click on the panel icon offers three things: Show, a switch that
brings the terminal down or puts it away, Preferences, and About Ghostty,
which opens inside the terminal and brings it down first if it is hidden.
With no terminal running there is nothing to draw that dialog, so the item is
greyed out.

Everything about tabs is on the menu a secondary click on a tab opens, and
the four splits are in the dropdown beside the new tab button.

Copy there can be greyed out with text selected. Ghostty works out whether
there is anything to copy when its own menu opens, not when this one does, so
after a right click inside the terminal with nothing selected the item stays
off until that menu is opened again with something selected.

That tab menu carries one item which is not a Ghostty action at all,
Preferences, because none of them reaches the shell. Ghostty does have
`app.new-window-command`, a window running a command, so the item asks for a
window running `gnome-extensions prefs`: the dialog opens, the command exits
and Ghostty closes the window it ran in. A window does flash while that
happens. The pinned config turns `wait-after-command` off so it cannot do
otherwise, which costs that Ghostty setting inside the quick terminal and
buys a window that always goes away.

The tab overview is in neither, because Ghostty does not publish an
action for it, and it is not among Ghostty's 74 default keybinds either,
while the button for it belongs to a title bar this window has not. So there
was no way to it at all, which is why the extension writes one into the
config file only the quick terminal reads:

```ini
keybind = ctrl+shift+g=toggle_tab_overview
```

That file is read after your own config, so this keybind wins over one of
yours on the same combination. The combination is the Tab overview row of the
Shortcuts page: change it there, or clear it to have the
extension write nothing and keep the key entirely to yourself.

Ctrl and Enter go to the terminal rather than to Ghostty. Ghostty binds the
combination to `toggle_fullscreen`, which cannot work on a window the shell
places: it goes fullscreen, Mutter sizes it itself, and the extension takes
it straight back, so the key was being spent on an action that undid itself.
The pinned config unbinds it, which sends the key through to whatever is
running in the terminal. `maximize` in the preferences is the way to fill
the screen, and it fills the work area and goes back.

Ctrl, Shift and N go the same way, for a worse reason. Ghostty binds it to
`new_window`, and a second window of the same process reads the same pinned
config, so it comes up with no decoration and no title bar. The extension
places only the first window the process owns, so nothing moves that one and
nothing closes it either, short of Alt and F4. The desktop launcher opens a
Ghostty window from your own config, which this file never touches.

Tab bar, opacity and theme reach Ghostty in a config file the extension
writes, and a change to any of them applies to the terminal that is already
open: the file is rewritten and Ghostty is asked to read its configuration
again. Your own `quick-terminal.conf` still overrides all three, since it is
loaded last. See the decision records on the
[precedence](../adr/0009-appearance-overrides-on-the-command-line.md) and on
the [file](../adr/0010-appearance-in-a-generated-config-file.md).

## From the command line

The extension exports a D-Bus interface on the shell bus name for scripts
and other keybinding tools:

```sh
gdbus call --session --dest org.gnome.Shell \
  --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method is.abn.GhosttyQuickTerminal.Toggle
```

`Show`, `Hide` and `ReloadConfig` are available the same way.
