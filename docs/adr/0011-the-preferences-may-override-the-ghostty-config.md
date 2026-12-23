---
type: Decision
title: The preferences may override the Ghostty config
description: Position, autohide and animation become extension settings that default to whatever Ghostty said, because a drop-down is not the only terminal a Ghostty config describes.
status: accepted
---

# The preferences may override the Ghostty config

## Context

Decision record 0003 reads four settings out of the Ghostty config and says
the extension holds only what Ghostty does not define. That reading was
right about where the values live and wrong about who they belong to.

`quick-terminal-position`, `quick-terminal-autohide` and
`quick-terminal-animation-duration` describe a window this extension draws
and Ghostty does not: the shell owns it, places it, animates it and hides it
when focus leaves. Ghostty's own quick terminal is not running. So the three
keys are read out of a file that also configures every other Ghostty window
a person opens, and the only way to change them was to edit that file by
hand, for a window Ghostty has no say over.

There is also nowhere else for them to go. Writing them back into the
generated appearance file of decision record 0010 would be writing settings
Ghostty will never act on, since the extension is the one acting on them.

## Decision

Position, autohide and animation duration become extension settings, each
with a value, `config` or `-1`, meaning the Ghostty config decides. That
value is the default, so nothing changes for anyone who does not open the
preferences, and decision record 0003 still describes what happens then.

The config Ghostty reported is kept as it came, and the overrides are a pure
function applied on top of it. Turning a preference back to "from the
Ghostty config" therefore returns to what Ghostty said without spawning
`ghostty +show-config` again.

The same shape covers the Ghostty settings the preferences now mirror into
the appearance file, font size, padding, cursor and the rest: every one of
them has a value that writes nothing at all, so the Ghostty config remains
the source of truth by default rather than by rule.

## Consequences

- A Ghostty config is no longer the only place the drop-down is described,
  which is the point, and which means two places can disagree. The
  preferences say which value wins on every row that can override one.
- `quick-terminal-screen` stays out of this. The `monitor` setting already
  overrode it before this record, by naming connectors Ghostty cannot name.
- The settings written into the appearance file are all optional, so the
  file is empty by default and a clean install still behaves exactly as
  decision record 0003 described.
