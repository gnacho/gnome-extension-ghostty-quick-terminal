---
type: Reference
title: Settings schema
description: Keys in the org.gnome.shell.extensions.ghostty-quick-terminal schema.
status: draft
---

# Settings schema

Schema id: `org.gnome.shell.extensions.ghostty-quick-terminal`.

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `toggle` | `as` | `['<Control>grave']` | Keybinding that shows, focuses or hides the terminal |
| `size-inc` | `as` | `[]` | Keybinding that grows the focused terminal by 5 percent |
| `size-dec` | `as` | `[]` | Keybinding that shrinks the focused terminal by 5 percent |
| `toggle-maximize` | `as` | `[]` | Keybinding that fills the work area with the focused terminal and puts it back |
| `maximize` | `b` | `false` | Fills the work area, leaving `size` and `span` untouched |
| `monitor` | `s` | `'config'` | Monitor to drop on: `config`, `focused`, `primary`, `pointer`, or a connector name such as `DP-1` |
| `size` | `i` | `40` | Percentage of the work area along the drop axis, 10 to 100 |
| `span` | `i` | `100` | Percentage of the work area across the drop axis, 10 to 100; not used when centered |
| `alignment` | `s` | `'center'` | Where a partial span sits on its edge: `start`, `center` or `end` |
| `tab-bar` | `s` | `'hidden'` | Tab bar placement: `hidden` or `bottom` |
| `override-opacity` | `b` | `false` | Use `opacity` instead of the Ghostty config |
| `opacity` | `d` | `0.95` | Background opacity, 0.1 to 1.0, when the override is on |
| `theme` | `s` | `''` | Ghostty theme for the quick terminal; empty keeps the configured one |
| `panel-icon` | `b` | `false` | Shows a top bar button that toggles the terminal |
| `ghostty-command` | `s` | `'ghostty'` | Program launched for the terminal; it must run Ghostty directly or `exec` it |
| `extra-args` | `as` | `[]` | Extra command line arguments for Ghostty |

Keys Ghostty defines are not duplicated here. See
[Configuration](../usage/configuration.md).
