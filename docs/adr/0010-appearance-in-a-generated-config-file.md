---
type: Decision
title: Appearance reaches Ghostty in a generated config file
description: The same three settings move from command line flags to a file the extension writes, because a reload re-reads files and re-applies the command line it started with.
status: accepted
---

# Appearance reaches Ghostty in a generated config file

## Context

Decision record 0009 sent tab bar, opacity and theme to Ghostty as command
line flags, and noted the cost in its consequences: the flags are read when
a terminal is launched, so a change applies to the next one. For a drop-down
that is deliberately kept alive across toggles, and whose shell may have been
running for weeks, the next one is a long way off. Meanwhile the preferences
offer three controls that appear to do nothing, which is a worse defect than
the missing feature.

Ghostty can reload. `src/apprt/gtk/class/application.zig` adds a SIGUSR2
handler that logs `received SIGUSR2, reloading configuration` and runs the
same reload action as the keybind, and that was confirmed against Ghostty
1.4.0 by signalling a running process and watching it read its files again.

Reloading does not help a flag, though. `Config.load` in
`src/config/Config.zig` rebuilds the configuration as defaults, then the
user's own files, then `loadCliArgs`, then the files named by `config-file`.
The command line it re-applies is the one the process was started with, which
is fixed. A setting changed afterwards is simply not there.

Files are different: they are read again on every reload, and repeating
`--config-file` is supported. Ghostty's own documentation for the key says
configuration files are loaded in the order they are defined, and a run with
`command` set to a different value in each of two files confirmed the second
one wins.

## Decision

The same three settings now become a config file the extension writes, passed
before the pinned `quick-terminal.conf`:

```
ghostty --class=… --gtk-single-instance=false \
  --config-file=?$XDG_RUNTIME_DIR/ghostty-quick-terminal/appearance-$WAYLAND_DISPLAY.conf \
  --config-file=…/quick-terminal.conf
```

The precedence 0009 measured is unchanged: the appearance still overrides the
user's own config, which is loaded earlier, and still loses to the pinned
file, which is loaded later. What changes is that a change to any of the
three rewrites the file and sends SIGUSR2, so it reaches the terminal that is
already open.

The file lives in the runtime directory because it is derived state, rewritten
whenever the extension is enabled and meaningless once the session ends. Its
name carries the Wayland display because a nested shell, which is how this is
tested, shares that directory with the session around it and would otherwise
write over the appearance another terminal is reading. The `?` prefix marks
it optional, so a terminal still starts if the file is not there.

Generating a config file means every value written into it has to be one
line, because Ghostty reads the file a line at a time and a value with a
newline in it stops being a value: whatever follows is read as a directive of
its own, and `command` is one of the directives Ghostty takes, which is the
program the terminal runs. Most of what is written is an enumeration checked
against a list or a number clamped to a range, so the only free text that
reaches the file is the two theme names and the CSS path. Those go through a
check, and a value that cannot be written as one line is dropped whole: a
theme nobody asked for is a surprise, a line nobody wrote is worse. The
settings are plain strings in the schema, which dconf hands to anything in
the session, so the preferences dialog offering a closed list is not where
this can be settled.

Every key is written on every change, including the ones at their default,
rather than left out. A file that says `gtk-tabs-location = top` is the same
as no file at all for a window with no title bar, and saying it keeps the
written state readable for anyone looking at the file to see what the
extension did.

## Consequences

- Changing the tab bar, the opacity or the theme applies to the running
  terminal. Measured in the headless harness by screenshotting the window
  before and after a theme change and comparing the luminance of its strip.
- There is now a file on disk that describes part of the configuration. It
  says in its header that it is generated and that edits are lost.
- Ghostty decides what a reload can apply to a surface that already exists.
  Anything it cannot apply live still takes effect the next time the terminal
  starts, which is where this started, so nothing is lost.
- `lib/appearance.js` renders configuration text rather than flags, and is
  still pure and unit tested. Adding a key stays a one line change.
- Writes are gathered rather than made one per key. Fifteen settings reach
  the file and a slider writes its key on every step it passes through, so a
  drag used to be dozens of files written and dozens of reloads. Changes now
  wait 120 ms for the rest of the gesture, and SIGUSR2 only goes out when the
  text Ghostty would read has actually changed. The file is still written
  every time, so a runtime directory that was swept gets it back.
- The extension writes to the runtime directory, which it did not before. A
  failure to write is not caught: it would be a broken session rather than a
  setting that quietly does nothing.
- Disabling the extension leaves the file behind, deliberately. The shell
  disables extensions when the screen locks, and the terminal is kept alive
  across that on purpose, so deleting the file there would strip the
  appearance off a terminal still in use the next time it reloaded. The file
  lives in the runtime directory, so the session end clears it anyway.
