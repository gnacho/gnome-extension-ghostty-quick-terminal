---
type: Decision
title: Appearance overrides reach Ghostty on the command line
description: Tab bar, opacity and theme are extension settings passed as flags, because they describe this window rather than the user's terminal.
status: accepted
---

# Appearance overrides reach Ghostty on the command line

## Context

Decision record 0003 keeps Ghostty's config as the source of truth and says
the extension only adds what Ghostty lacks. Tab bar placement, background
opacity and theme are all Ghostty keys, so by that rule they do not belong
in GSettings.

The drop-down is not a regular Ghostty window though. People asked for a
translucent drop-down over an opaque main terminal, a different theme so
the two are told apart at a glance, and the tab bar visible inside a window
that has no title bar to draw tabs in. Setting those in the Ghostty config
changes every Ghostty window, which is the opposite of what was asked.

Ghostty loads the user's config first, then the command line, then files
passed with `--config-file`. The pinned `quick-terminal.conf` is passed that
way precisely so a drop-down cannot lose the keys it needs. Measured on
Ghostty 1.4.0 with a `command` key set to a different value in each place:
the command line beat the user config, and the file passed with
`--config-file` beat the command line.

## Decision

Three settings describe the quick terminal window only: `tab-bar`,
`opacity` behind `override-opacity`, and `theme`. They are turned into
Ghostty flags by `lib/appearance.js` and placed before `--config-file`, so
they override the user's config and the pinned file still wins over them.

Each one has an off state that passes no flag at all, which keeps the
Ghostty config in charge by default and keeps 0003 true for anyone who does
not touch these.

Top tabs are not offered. Ghostty accepts only `top` and `bottom` for
`gtk-tabs-location`, it draws top tabs in the title bar, and the pinned file
sets `gtk-titlebar = false` where no flag can reach it, so `bottom` is the
only placement that shows anything. A drop-down launched with
`--gtk-tabs-location=bottom --window-show-tab-bar=always` on top of the
pinned `window-decoration = none` was checked to show the bar along its
bottom edge, translucent background included.

## Consequences

- The flags are read when a terminal is launched, so a change applies to
  the next one rather than to a running shell session. This is what decision
  record 0010 later fixed, by moving the same three settings into a file the
  extension writes and reloading it. The precedence measured here still
  holds; only the mechanism changed.
- The window keeps `gtk-titlebar = false` and `window-decoration = none`
  from the pinned file in every case.
- Theme names are case sensitive and a name Ghostty does not know is
  ignored rather than fatal, so a typo costs the theme and not the
  terminal.
- Adding more appearance keys later is a flag and a setting, not a new
  mechanism, but each one is another place where the two configurations can
  disagree.
