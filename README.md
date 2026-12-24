# Ghostty Quick Terminal for GNOME Shell

A drop-down terminal for GNOME on Wayland, rendered by Ghostty.

Ghostty has a quick terminal of its own, but on Linux it needs the
`wlr-layer-shell` protocol, and Mutter does not implement it. On GNOME the
feature is simply disabled. This extension fills that gap from the other
side: the shell launches a dedicated Ghostty process as its own Wayland
client and does what the layer shell would have done, which is placing the
window, keeping it above everything, sticking it to every workspace, hiding
it from the switcher and sliding it in and out. Ghostty does everything a
terminal does, with your own config, fonts, theme and shell integration.

## Requirements

- GNOME Shell 50 or 51 on Wayland
- Ghostty 1.3 or later on the path

## Install

```sh
make build
make install
```

Log out and back in, then enable it:

```sh
gnome-extensions enable ghostty-quick-terminal@abn.is
```

Press Control and Escape to drop the terminal down.
Press it again to put it away. `Ctrl+Down` and `Ctrl+Up` resize it while it
is on screen. The first one can be changed in the preferences.

The icon in the top bar does the same with the pointer: a primary click
toggles the terminal, and a secondary click offers a Show switch, the
preferences and About Ghostty. A right click on a tab has the tab actions,
copy and paste, and one inside the terminal opens Ghostty's own menu.

The tab bar sits at the bottom and carries a new tab button, a View Open Tabs button and a menu
with the four splits. GTK keeps those in the title bar, which a drop-down
has not, so the tab bar is drawn as the title bar to hold them. Turning that
off in the preferences leaves no button for any of them.

The bar brings minimise, close and a main menu button along with it, and all
three are hidden by default: a drop-down cannot be minimised in any useful
way, and the main menu holds nothing that a right click on the terminal does
not. Preferences bring them back.

`Ctrl+Shift+G` opens Ghostty's tab overview. Ghostty leaves the overview
unbound and draws its button in a title bar this window has not, so the
extension adds the keybind to the config only the quick terminal reads. That
combination is a preference, like the ones for tabs, splits, copy and paste:
the Shortcuts page shows what your Ghostty config gives each of them and lets
you press another for the quick terminal alone.

## Configure

Position, autohide, animation duration and screen come from the Ghostty
config, so one file drives both the quick terminal here and the one Ghostty
would give you on a layer-shell compositor:

```
quick-terminal-position = bottom
quick-terminal-autohide = true
quick-terminal-animation-duration = 0.15
```

Changes apply when the file is saved, and the preferences mirror those three
rows so you can override them for the quick terminal alone without touching
the file every other Ghostty window reads too.

The rest the extension keeps on its own: the shortcuts, the size along the
drop axis, how much of the edge it covers and where, which monitor to drop
on, whether to show the panel icon, and the look of this window alone, from the tab
bar and the background opacity to the theme, font size, padding and cursor.
Every appearance row has a value meaning the Ghostty config decides, which
is where they start, except for the tab bar at the bottom. Open them with:

```sh
gnome-extensions prefs ghostty-quick-terminal@abn.is
```

Scripts and other keybinding tools can toggle the terminal over D-Bus:

```sh
gdbus call --session --dest org.gnome.Shell \
  --object-path /org/gnome/Shell/Extensions/GhosttyQuickTerminal \
  --method is.abn.GhosttyQuickTerminal.Toggle
```

## How it works

The extension launches a dedicated Ghostty process and matches its window
by pid, so it knows which window is its own without guessing by class or
title. Hiding asks
Mutter to stop showing the window, so the shell and other extensions see it
as hidden, and hands focus back; showing lets Mutter show it again, then
activates and animates it. Nothing polls, and no timer runs while the
terminal sits idle. Disabling the extension
ends the terminal, except when the screen locks, where the process is kept
so a running job survives the lock.

The design and its alternatives, including why Ghostty's wasm build and
libghostty were not used, are recorded in [docs/adr](docs/adr/index.md), and
written up at length in [A drop-down Ghostty on
GNOME](https://abn.is/void/a-drop-down-ghostty-on-gnome/).

## Develop

```sh
make check          # lint, schema, metadata and unit tests
make test/headless  # drive the built extension in an isolated headless shell
make help           # everything else
```

The headless harness boots a private GNOME Shell on its own session bus and
config directories, installs the package, toggles the terminal over D-Bus
and checks where the window ends up. See [docs](docs/index.md) for the
full documentation bundle and [AGENTS.md](AGENTS.md) for the working
conventions.

## License

[MIT](LICENSE)
