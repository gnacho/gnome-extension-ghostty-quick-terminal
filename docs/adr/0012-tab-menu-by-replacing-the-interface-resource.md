---
type: Decision
title: The tab menu is extended by replacing Ghostty's interface resource
description: Items reach the menu a tab opens through G_RESOURCE_OVERLAYS and a copy of the interface file read out of the installed binary, because the menu is built in Ghostty's process from a resource and there is no bus call that adds to it.
status: accepted
---

# The tab menu is extended by replacing Ghostty's interface resource

## Context

A drop-down terminal puts its tab bar within easy reach of the pointer, and
on Ghostty 1.4.0 a secondary click on a tab answers with a single item,
`Change Tab Title…`. Everything else the window can do, the four splits, a
new tab, the command palette, the Ghostty configuration, is reachable only
from the main menu button, from the body of the terminal, or from the
keyboard.

Decision record 0002 draws the line this project works along: Ghostty draws,
the shell owns the window. The menu is inside what Ghostty draws, so the
usual ways in are not available. There is no action to call: the window
publishes actions the extension can activate, which is how
`src/lib/windowActions.js` works, but activating an action is not the same as
being listed in a menu. Nor can the shell draw over it: the popover is a
Ghostty surface, and a shell actor placed on top would not follow it.

What is available is the file the menu is built from. Measured on the
installed Ghostty 1.4.0:

- `/com/mitchellh/ghostty/ui/1.4/window.ui` is the only `window.ui` in the
  binary and the only resource carrying `tab_context_menu`.
- The menu is wired from that file: the `AdwTabView` the window puts its tabs
  in carries `<property name="menu-model">tab_context_menu</property>`.
- GIO reads `G_RESOURCE_OVERLAYS`, which replaces a resource inside a binary
  with a file on disk, and the extension is the process that launches
  Ghostty, so it is in a position to pass it.

## Decision

The extension reads the interface file out of the Ghostty binary that is
installed, inserts the items into the tab menu, writes the result beside the
appearance file in the runtime directory, and launches Ghostty with
`G_RESOURCE_OVERLAYS` naming that file.

Read out of the binary rather than carried as a copy. A copy would be a
second window definition to keep in step with Ghostty, and an update would
leave the window built from a file that no longer describes it. Reading what
is installed means the file always matches the Ghostty in use, and the price
is that the items are inserted into a file whose shape is only partly known:
the menu is found by its id, the items go in at the end of that element, and
everything else is passed through untouched.

Refused rather than guessed at, whenever the shape is not the expected one. A
file without the menu, or with a menu that is never closed, returns nothing
to overlay and the terminal launches exactly as it does today. The same goes
for a failure to read the binary or to write the file. A menu item is not
worth a window that fails to build.

Only actions the window really publishes, and only the few a menu about one
tab is about: a new tab, closing it, copy, paste and the command palette. The splits came out again
after the first version shipped them, because the button beside the new tab
one, in this same bar, already opens all four, and the Ghostty configuration
came out with them: it belongs to Ghostty rather than to one tab.

Closing a tab, copying and pasting act on the tab that is selected, and
Ghostty publishes no counterpart for the clicked one, so on their own they
would act on the wrong tab. The interface file settles that too. The tab view
emits `setup-menu` with the clicked page before the menu opens, and
GtkBuilder looks up a signal handler it was not given among the loaded
libraries, so a second handler on that signal names libadwaita's
`adw_tab_view_set_selected_page`, whose arguments are the ones the signal
hands over. The clicked tab becomes the selected one, and every item acts on
it. The signal comes again without a page when the menu closes, and libadwaita
logs a failed assertion and does nothing. In a file without that signal the
three items are left out.

Moving a tab is
left out because there is no action at all: `move_tab` is
a keybind in Ghostty 1.4.0 and in its main branch, and nothing runs a
keybind. Dragging a tab along the bar reorders it, and the palette lists Move
Tab Left and Move Tab Right, so a pointer is not shut out of it.

One item is not a Ghostty action: Preferences. A menu Ghostty draws can
activate nothing but Ghostty's own actions, and none of them reaches the
shell, which is why ddterm can put its preferences on a tab menu and this
cannot: ddterm ships the terminal and the menu points at `app.preferences` in
its own process. What Ghostty does have is `app.new-window-command`, a window
running a command, and the command can be `gnome-extensions prefs`. So the
item opens the dialog by way of a window that flashes and closes, which is
the price of a menu drawn by somebody else's process.

That window closing is pinned, not hoped for. `wait-after-command` goes off
in `quick-terminal.conf`, which is loaded last and cannot be undone: with it
on, measured, the window stays, and by the first lines of that same file a
second window of this process has no decoration and nothing that closes it,
which is the state `ctrl+shift+n` is unbound to avoid. The cost is a Ghostty
setting taken away from the quick terminal, where its effect is to leave a
dead window where a relaunch is cheap.

Behind a setting, `tab-menu`, on by default, and the preferences say that it
takes effect the next time the terminal starts: a resource overlay is read
once, when the process starts, so unlike the appearance this cannot reach a
terminal that is already open.

## Consequences

Reading the resource needs GLib's `gresource`, which ships in glib's
development package and is not everywhere. Nothing here is worth making that
a dependency, so without it the extension passes no overlay and the menu
stays as Ghostty ships it. This is checked once per installed binary and the
answer is kept until an update replaces it, so the cost is one subprocess on the first launch, where a process is
about to be spawned anyway.

The items carry labels already translated, with no `translatable` attribute
left in the file. GTK would otherwise look them up in Ghostty's own
catalogue, which has none of the extension's strings.

A Ghostty that rearranges `window.ui` does not break the window; it stops the
items appearing, which is the failure this is designed to have.

The variable is inherited by whatever Ghostty starts. A regular Ghostty opened
from the terminal would get the menu too, and `gjs` prints a line about the
overlay. Ghostty's `env` setting does not take away a variable Ghostty was
started with: measured, it is still there. So `command` in the generated config
names a script that unsets it and becomes the shell Ghostty reports. The script
has the name of that shell, because the name is what Ghostty goes by to set up
its shell integration. A `command` with arguments, or one in the extra
arguments, is left as it is, and there the variable is still inherited. The same
goes for a runtime directory mounted without permission to run anything.

## Verification

- `tests/run.js` covers the pure half: the item Ghostty ships stays at the
  top, every action is written, a file without the menu or with a menu that
  is never closed is refused, a file already carrying the items is left
  alone, labels go through gettext and are escaped as XML.
- The replacement is what GTK parses, shown by renaming the menu's id in it:
  GTK answers `Error building template class 'GhosttyWindow': Object with ID
  tab_context_menu not found`, which it can only have learnt from the
  replacement.
- The generated file was built by `Gtk.Builder` and the resulting
  `GMenuModel` walked: `Change Tab Title…` first, then the three sections,
  the command on Preferences arriving as the array of strings it was written
  as rather than as a plain string.
- Ghostty 1.4.0 launched with the overlay builds its window with no GtkBuilder
  diagnostics at all.
- Preferences was activated on a Ghostty launched with a config asking for
  `wait-after-command` and `quick-terminal.conf` behind it: the dialog opened
  and the window closed itself anyway, which is both halves of that item in
  one measurement.
