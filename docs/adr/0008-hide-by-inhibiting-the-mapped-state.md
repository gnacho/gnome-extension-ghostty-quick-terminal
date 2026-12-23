---
type: Decision
title: Hide by inhibiting the mapped state
description: Why the quick terminal is hidden by inhibiting its window's mapped state in Mutter instead of hiding only its compositor actor.
status: accepted
---

# Hide by inhibiting the mapped state

## Context

[0004](0004-hide-by-hiding-the-actor.md) hides the terminal by hiding its
compositor actor, because Mutter refuses to minimise a window that is hidden
from the window list, and the skip-taskbar flip that minimising needs crashed
the overview. Only Clutter knew about that hide. To Mutter the window stayed
showing on its workspace and not hidden, at its full frame rectangle, on every
workspace.

Anything that asks Mutter which windows are on screen took that at face value.
A panel extension that turns opaque while a window touches the top bar saw the
hidden terminal, whose frame starts at the bottom edge of the panel, and kept
the panel opaque from the first time the terminal was shown until Ghostty
exited. Dock autohide logic has the same shape. Mutter also showed the actor
again whenever it synced actor visibility, at the end of workspace switches
and window effects, so the extension had to watch the actor and hide it again.

## Options considered

**Keep hiding the actor and move the frame away from the panel while
hidden.** Mutter keeps the frame on the work area, so a top terminal can only
move down, it still overlaps docks and other edges, and at full size there is
nowhere to go. It treats one symptom.

**Publish the hidden state for other extensions to read.** A D-Bus property or
a marker on the window only helps extensions that know about this one.

**Inhibit the mapped state.** Mutter exports `meta_window_inhibit_mapped()` and
`meta_window_uninhibit_mapped()`. A window whose mapped state is inhibited is
not showing on its workspace, so Mutter hides it the way it hides a minimised
window: the window is marked hidden, its actor is hidden without an effect and
stays hidden through visibility syncs, focus moves on, and it cannot be
focused until it shows again. `skip-taskbar` is not involved, so the overview
has nothing to rebuild.

## Decision

Hide by inhibiting the window's mapped state once the slide completes, and
show by lifting the inhibit before activating the window. Activation runs
Mutter's pending visibility pass, so the window is showing by the time it takes
focus. Mutter shows and hides the actor; the extension only moves it. A hidden
terminal stays inhibited across a lock, and re-adoption on unlock takes the
owned window that is still inhibited.

This supersedes the actor hide in 0004. Its reasons for not minimising still
hold.

## Consequences

- Mutter, the shell and other extensions see a hidden terminal as hidden.
  Anything built on `showing_on_its_workspace()` or `is_hidden()` leaves it
  out.
- The guard that hid the actor again after Mutter showed it is gone. Mutter
  keeps the actor hidden on its own.
- Hiding is still not minimising: `skip-taskbar` is set once at adoption and
  never flipped. Unlike minimising, the inhibit does not hide the terminal's
  transient dialogs.
- Disabling the extension outside a lock leaves a terminal that is not visible
  inhibited, and inhibits one caught mid-slide. The inhibit is Mutter state on
  that window and ends when the window is unmanaged, which terminating its
  process does right after. Lifting it first would show the terminal and play
  the shell's close animation while the process exits. If the process outlived
  the signal, the window would stay hidden with nothing left to show it.
- Nothing in Mutter or the shell inhibits this window, so its inhibited state
  stands for the extension's own inhibit. Another extension inhibiting the
  same window would break that assumption.
- The filter from [0006](0006-filter-hidden-terminal-from-workspace-animation.md)
  stays. The workspace switch animation shows a clone only while its window is
  showing, so the inhibited terminal's clone would be hidden anyway, but the
  filter keeps the clone from being built at all.
- The headless harness checks that Mutter reports the hidden terminal as
  hidden, and the shown one as showing and focused, including across a lock,
  and that unlock re-adopts the parked terminal when its process has a
  minimised second window.
