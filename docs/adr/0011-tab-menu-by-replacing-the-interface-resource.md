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

Only actions the window really publishes. The splits are `win.split-right`
and its three companions, which is what Ghostty's own new tab button uses in
the same file, so they resolve from the tab bar as surely as they do from
that button. `split-tree.new-split`, which the menu on the body of the
terminal uses, belongs to a group inserted on the surface and would not
resolve from the tab bar at all.

Closing a tab is left out. Ghostty has a separate action for the clicked tab
where it needs one, `win.prompt-context-tab-title` beside the ordinary
`win.prompt-tab-title`, and it has no such counterpart for closing: the
binary carries `close-tab` and `prompt-context-tab-title` and no
`close-context-tab`. `win.close-tab` acts on the tab that is selected, which
in a menu opened from another tab would close the wrong one. Moving a tab is
left out for the plainer reason that there is no action at all, only the
`ctrl+shift+page_up` and `page_down` keybinds.

Behind a setting, `tab-menu`, on by default, and the preferences say that it
takes effect the next time the terminal starts: a resource overlay is read
once, when the process starts, so unlike the appearance this cannot reach a
terminal that is already open.

## Consequences

Reading the resource needs GLib's `gresource`, which ships in glib's
development package and is not everywhere. Nothing here is worth making that
a dependency, so without it the extension passes no overlay and the menu
stays as Ghostty ships it. This is checked once per enable and the answer is
kept, so the cost is one subprocess on the first launch, where a process is
about to be spawned anyway.

The items carry labels already translated, with no `translatable` attribute
left in the file. GTK would otherwise look them up in Ghostty's own
catalogue, which has none of the extension's strings.

A Ghostty that rearranges `window.ui` does not break the window; it stops the
items appearing, which is the failure this is designed to have.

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
  `GMenuModel` walked: `Change Tab Title…` first, then the three sections
  holding the eight items, targets intact.
- Ghostty 1.4.0 launched with the overlay builds its window with no GtkBuilder
  diagnostics at all.
