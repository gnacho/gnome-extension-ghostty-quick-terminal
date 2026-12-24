# Knowledge base log

Tracks how this documentation bundle evolves: pages added, deprecated or
restructured. Software release notes and the repository changelog live
elsewhere.

## 2026-09-04

- Created the bundle with the initial section layout and an overview page.
- Added the contributor guide and maintainer guide.
- Added the first decision record on the documentation format.
- Added decision records 0002 (Ghostty draws, the shell owns the window)
  and 0003 (Ghostty config is the source of truth) after evaluating the
  wasm, libghostty and VTE routes.
- Added the approach page, the components page, installation and
  configuration guides, the settings reference and the testing guide.
- Rewrote the overview to reflect the first working version.
- Added the releasing guide covering the GitHub workflows and the upload
  to extensions.gnome.org.
- Documented the clipboard-tool exception to autohide on the approach page
  and the components table.
- Rewrote the releasing guide for Release Please.
- Noted the ESLint tooling in the contributing guide.
- Documented the shipped override file and Ghostty's config-file load order
  on the approach page and the components table.

## 2026-09-08

- Rewrote the setup and workflow steps in the contributing guide now that
  pre-commit owns the git hooks and the quality gates.

## 2026-09-29

- Documented on the approach page that the terminal is hidden by hiding its
  compositor actor, not by minimising, after a shell crash traced to the
  skip-taskbar flip that minimising a skip-taskbar window requires.
- Added decision record 0004, superseding the hidden by minimising
  consequence in 0002.

## 2026-10-05

- Documented on the approach page that the hidden actor is clipped to
  nothing, after the workspace switch animation was found drawing its clone
  of the hidden terminal over every transition.
- Added decision record 0005 on clipping the hidden actor.

## 2026-10-11

- Documented on the approach page that the hidden terminal is filtered out of
  WorkspaceGroup rather than clipped, after degenerate 0x0 clipping was traced
  to NaN transforms, clutter_actor_allocate failures, and Mutter damage
  tracking breakdowns causing visual ghosting.
- Added decision record 0006 on filtering the hidden terminal from workspace
  animations, superseding 0005.

## 2026-11-01

- Changed how Ghostty is launched: the process is spawned with
  `Gio.SubprocessLauncher` and its window is matched by pid, after Ghostty 1.4
  was found to crash on startup as a `Meta.WaylandClient` subprocess, leaving
  the toggle with no window.
- Added decision record 0007 on launching without `Meta.WaylandClient`.
- Updated the components table, the overview and the approach page, which
  described the process as a Mutter client.

## 2026-11-24

- Added GNOME Shell 51 support in `metadata.json` and the installation docs,
  and deferred initial window placement until first map to avoid Mutter 51
  pre-map `move_resize_frame` warnings.
- Kept hidden terminals hidden across workspace switches and screen lock/unlock
  by guarding actor visibility, evicting focus from hidden windows and parking
  pre-lock visibility across lock disables.
- Restricted focus restoration on hide to the active workspace so hiding on an
  empty or different workspace no longer jumps back to another desktop.
- Added an invisible open-edge drag handle and window-manager resize listener
  so resizing the quick terminal updates and persists `size`.

## 2026-12-02

- Documented on the approach page that the terminal is hidden by inhibiting
  its window's mapped state, after other extensions were found treating the
  hidden terminal as a window on screen, such as a panel that stayed opaque
  because the hidden frame touched it.
- Added decision record 0008 on hiding by inhibiting the mapped state,
  superseding the actor hide in 0004.
- Noted in the testing guide that the harness checks Mutter's own hidden state,
  re-adoption on unlock next to a minimised second window of the terminal's
  process, and that disabling ends a hidden terminal without showing it again.

## 2026-12-22

- Added decision record 0011 on the preferences overriding the Ghostty
  config, which amends 0003. Position, autohide and the animation describe a
  window Ghostty does not draw, and the only way to change them was editing
  the file that configures every other Ghostty window too. They are settings
  now, defaulting to whatever Ghostty said, and a note on 0003 points at the
  amendment.
- The configuration page grew the rows the preferences grew with it: the
  three above, a dark theme beside the light one, the window theme, font
  size, padding, cursor shape and blink and confirming a close. Every one of
  them has a value meaning the Ghostty config decides, which is the default.
- Documented Ghostty's menu without a title bar, since the panel icon now
  carries it. The tab overview is the one item missing, because Ghostty
  publishes no action for it, so the page says where it is instead: in the
  command palette, or behind a keybind of your own. Deliberately not pinned
  by the extension, which would win over a user's own.
- The tab bar rows changed shape. Measuring what the old `hidden` wrote
  showed it hid nothing: it set `window-show-tab-bar = auto`, which brings
  the bar in as soon as there are two tabs. Hiding is a different Ghostty
  setting from placement, so the row offers top, bottom and hidden, with a
  switch for keeping the bar with a single tab, and `gtk-tabs-location` is
  only written when there is a side to write.
- Ctrl and Enter went back to the terminal. Ghostty binds it to
  `toggle_fullscreen`, which is an action this window cannot have: the
  extension already calls `unmake_fullscreen` on placement, because Mutter
  sizes a fullscreen window itself and leaves the size, the span and the
  position with nothing to do. So the key was being spent on something that
  undid itself. The pinned config unbinds it, and `unbind` rather than
  `ignore` because unbind sends the key through to the child command while
  ignore swallows it.
- The first check of that unbinding was wrong, and worth writing down
  because it looked right. `ghostty +list-keybinds --config-file=<file>`
  printed no `ctrl+enter`, which was read as the binding being gone. It
  does not take that flag: it exits 1 and prints nothing at all for any
  file, even one holding a single comment, so an unbinding that had done
  nothing would have looked identical. The harness then died on the exit 1
  under `set -e`, which is the only reason it was caught. `XDG_CONFIG_HOME`
  does work, and the real answer is 74 bindings without the pinned config
  and 72 with it, with `ctrl+enter` and `ctrl+shift+n` the two that go. The
  step asserts the difference is exactly two, so an empty answer cannot
  pass as a successful unbinding ever again.
- The tab bar got its buttons, after the same report three times over:
  no new tab, no splits, no overview, and nothing on screen suggesting any
  of them existed. The first two answers were explanations, which was the
  mistake. Ghostty has the menus: `window.ui` carries a `tab_context_menu`
  and a `main_menu` with all four splits, New Tab, the command palette and
  the Config submenu, and `surface.ui` carries a context menu with the same
  material. What it has not is anywhere to put the buttons: the new tab
  button, the View Open Tabs button and the main menu button all live in a
  box inside `AdwTabBar` whose visibility is bound to
  `titlebar_style_is_tabs`, and the pinned config sets `gtk-titlebar =
  false` because a drop-down has no title bar. So the box was never shown.
  `gtk-titlebar-style = tabs` draws the tab bar as the title bar and brings
  all three along, which is now a preference, on by default.
- Then the other half of the same report: the bar arrived carrying minimise,
  close and a main menu button, and none of the three belong on a drop-down.
  There is no Ghostty setting for either. Its `GtkWindowControls` carry no
  `decoration-layout` of their own, so they follow the GNOME one, and the
  main menu button is a plain widget in the bar. `gtk-custom-css` is the only
  way to reach them, so the extension writes a CSS file next to the
  appearance one and points at it with a leading `?`. Both are hidden by
  default, as preferences.
- The selectors had to be narrow. The dropdown that opens the splits is a
  menu button too, so `tabbar menubutton` would have taken the splits away
  along with the menu. The main menu button is a direct child of a box and
  the dropdown is a child of `splitbutton`, hence `tabbar box > menubutton`,
  with a test asserting the CSS never names `splitbutton` at all. Nothing
  here is hidden outright either: GTK CSS has no `display`, so it is opacity
  with every size collapsed.
- The preferences window stopped opening while that was going in, and the
  harness was what noticed, ten minutes after the fact: two rows were
  declared after the function that syncs them, so `syncBar()` ran into a
  lexical declaration that had not initialised yet. ESLint now carries
  `no-use-before-define` for variables, with functions and classes left
  alone since hoisting them is deliberate here. The rule was checked by
  putting the broken order back: it flags the same two lines the crash came
  from, and passes on the fixed order. A window nobody opens until they open
  it needs a static check, because every other gate here says nothing about
  it.
- A correction to what was written here before: Ghostty's `tab_context_menu`
  holds a single item, Change Tab Title. The earlier reading that credited it
  with the splits and a new tab came from an `awk` range that ran past the
  end of the menu into `main_menu`. A right click on a tab renames it and
  nothing more, a right click on the terminal itself is the one with the
  splits, and no extension can add items to either: they are drawn by
  Ghostty's process.
- The bar with a single tab is on by default too, and the setting no longer
  depends on where the bar sits. It used to be silenced whenever the
  location was left to the Ghostty config, which is how a window could end
  up with one tab, no tab bar and therefore no button for a second tab: the
  pointer could not reach the thing that would have made the bar appear.
  Where the bar sits and whether it shows are two separate Ghostty
  settings, and they are written separately now.
- Ctrl, Shift and N went back too. Ghostty binds it to `new_window`, and
  the window it opens belongs to the same process, so it reads the same
  pinned config and comes up with no decoration and no title bar, while the
  extension places only the first window the process owns. The result was a
  window with nothing to grab it by and nothing to close it with. Unbound
  as well. The reported symptom was the fullscreen key; this one came out
  of reading what else the 74 defaults would do to a window the shell owns.
- A step in the harness was failing on a catalogue that was fine. The
  pipeline was `msgunfmt | grep -q`, and under `pipefail` the `grep -q`
  closes the pipe on its first match, `msgunfmt` dies of SIGPIPE, and 141
  comes back as the status of the pipeline. 28 failures in 40 tries, and
  nothing wrong with the catalogue at all. The output goes into a variable
  now. Two more places had the same shape, and the one checking the shell
  log for extension errors was the one that mattered: a SIGPIPE there reads
  as a false `if`, so a session full of errors would have passed as clean.
- The resize arrows were the wrong way round. They shipped with Ctrl and up
  growing the terminal, which reads fine as "up means more" and wrong as
  soon as you watch it: a terminal dropping from the top grows by pushing
  its bottom edge down, so the arrow and the edge disagreed. Verified rather
  than assumed: `quick-terminal-position` defaults to `top` and that is what
  the reporter was running. The defaults swapped, so the arrow now points
  the way the edge travels, and the harness asserts the new direction.
- The tab overview got a keybind of its own. Ghostty binds 74 keys out of
  the box and the overview is not one of them, and it draws the button for
  it in a title bar a drop-down has not, so there was no way to reach it at
  all: not a menu item, not an action on the bus, nothing. The extension
  writes `keybind = ctrl+shift+d=toggle_tab_overview` into the config file
  only the quick terminal reads. This is the one appearance key that ships
  with a value, which is a deliberate exception to every other one of them
  defaulting to silence: it adds a way in where Ghostty left none, rather
  than changing something that already worked, and it never reaches a
  Ghostty window that has a title bar to click. `ctrl+shift+d` was picked
  because the 74 defaults leave it free. A value that is not a plain
  combination is dropped rather than written, since Ghostty answers a line
  it cannot parse with a warning in a log nobody is watching.
- The theme row became a searchable picker. Typing a name was the one place
  a mistake was invisible: Ghostty ignores a theme it does not know without
  a word, so a wrong capital looked like a setting that did nothing. The
  list is asked of Ghostty, 819 themes measured here, and only two things
  are pinned above the alphabet: the ones Ghostty signs itself, which is a
  fact rather than taste, and a short group of widely used ones. Three of
  those were wrong from memory and were corrected against the real listing.
- Outputs are named as the desktop names them, taken from Mutter rather than
  from GDK, which calls a monitor by its marketing description. Two
  identical monitors share that name, so the connector stays alongside it.
- Added a translations section to the contributor guide. Every string the
  preferences and the panel menu show goes through gettext, the catalogues
  live in `po/` and the packer compiles them, so there is no compiled
  catalogue in the tree. Two constraints are written down because the
  extraction depends on them: a message has to be one literal, and a module
  with no GNOME imports marks its strings for the caller to translate.
- The Ghostty command left the preferences. A settings dialog is not where
  anyone goes looking for a path, and the key is still there for the few who
  need it, which the reference now says.

- Documented the Monitor setting on the configuration guide and the settings
  reference: the terminal can now follow the focused window or stay on one
  output named by connector, beyond what `quick-terminal-screen` covers.
- Documented the grow and shrink shortcuts, including why they ship unset:
  a bound combination stops reaching applications.
- Documented the optional panel icon on the configuration guide, the settings
  reference and the components table.
- Added decision record 0009 on appearance overrides reaching Ghostty on the
  command line, and documented the tab bar, opacity and theme settings.
- Reviewing the branch against Ghostty's own settings turned up a defect that
  had nothing to do with the review: `maximize = true` or `fullscreen = true`
  in a user's Ghostty config left the drop-down covering the screen with Size,
  Span and the position doing nothing at all. Mutter's `constrain_maximization`
  hands a maximized window the whole work area and overrules
  `move_resize_frame`, so the extension was asking for a geometry that was
  being thrown away, and its retry loop ran to exhaustion each time. The
  window is now taken back before it is placed, which also covers Ghostty's
  own maximize and fullscreen keybinds, and the pinned config file turns both
  settings off so a terminal never starts that way. Measured both ways: the
  harness step passes with the fix and fails without it.
- Maximize was reachable only through a shortcut that comes unbound, so the
  preferences now carry the switch the documentation already described, and
  Size, Span and Alignment grey out while it is on.
- Maximize is a state of its own rather than a size of 100 percent, which is
  how ddterm does it and is better than what I had in mind: the size and the
  span keep their values while it is on, so turning it off puts the terminal
  back without anything having to remember where it was. The shortcut has no
  combination by default for the same reason the resize ones do not, and
  F11, which ddterm uses, would be worse than most: the shell would hold it
  for this while every application lost its full screen key. The resize
  shortcuts do nothing while maximized, the same way they do nothing while
  the terminal is hidden, and dragging the window with the window manager
  turns it off, since that is asking for a size again.
- Appearance settings apply to the terminal that is already open, which took
  finding out that a reload does not help a command line flag. Ghostty's
  `Config.load` rebuilds everything from defaults, the user's files, the
  command line and then the files named by `config-file`, and the command
  line it re-applies is the one the process started with. So the three
  appearance settings moved into a file of their own, passed before the
  pinned one and therefore still beaten by it, and a change rewrites that
  file and sends SIGUSR2, which Ghostty handles by reloading. Measured by
  screenshotting the open window before and after a theme change rather than
  by trusting that a reload reaches a live surface. The file name carries the
  Wayland display: the nested shell the harness runs shares the runtime
  directory with the session around it, and without that it would write over
  the appearance of the terminal in the real session.
- The terminal can now cover part of its edge instead of the whole of it,
  aligned to the start, the centre or the end. This is the one idea from
  ddterm worth taking, rather than a setting Ghostty already has: on a wide
  screen a drop-down from edge to edge is a long way for the eyes, and
  `ghostty +show-config --default` has no key for it, so ADR 0003 is not in
  the way. Resizing the window sideways reads the span back, which it has to:
  otherwise the next placement would undo the drag.
- Checked whether plugging a monitor in or out needs its own handler now
  that a setting can name a connector, since neither this extension nor the
  other quick-terminal extensions listen for `monitors-changed`. It does
  not: in Mutter `on_monitors_changed_internal` reloads the work areas,
  which invalidates each workspace and emits `workareas-changed`
  (`src/core/display.c` and `src/core/workspace.c` on 51.2), and that signal
  already re-places the terminal. Said so where it is connected.
- The harness opens the preferences for real, which took learning how GNOME
  hosts them: `org.gnome.Shell.Extensions` is a bus-activated `gjs` service
  that calls `Adw.init()` and builds an `Adw.PreferencesWindow` with no
  GtkApplication behind it, so the window carries no application id and has
  to be matched by title. The harness starts that service itself to keep its
  log, where `Failed to open preferences` is reported, and checks the window
  shows the rows rather than the error page a throwing `fillPreferencesWindow`
  would leave.
- Setting a shortcut now says when the combination is already taken, naming
  the action that holds it, and offers to take it over rather than doing so
  quietly. The scan reads the window manager, shell, Mutter and media-keys
  schemas plus the custom shortcuts, which is what preferences can reach
  from outside the shell; an application that grabs a key for itself is not
  visible there. Measured against this desktop: 196 actions, 102 of them
  bound, with `<Super><Alt>Up` reported as the overview shortcut and
  `<Alt><Super>Down` matching `<Super><Alt>Down` regardless of the order.
  The scan is re-run on every change rather than cached, since a shortcut
  can also be taken while the window is open; it measures 7 ms, and the
  worst case, every row re-checking after one change, 63 ms.
- Dropped `quick-terminal-space-behavior` from the settings after reading
  what Ghostty does with it: the key is implemented on macOS only and on
  Linux the behaviour is always `move`, which is what sticking the window
  already gives. Honouring it here would make the extension behave
  differently from Ghostty, which is the opposite of what ADR 0003 asks for.
- Confirmed the monitor lookup holds on both shell versions the metadata
  claims: `meta_monitor_manager_get_monitor_for_connector`,
  `meta_monitor_manager_get_monitors`, `meta_monitor_get_connector` and
  `meta_monitor_get_display_name` are all in the Mutter 50 headers, and
  introspection shows them on 51, so no version guard is needed.
- Extended the headless harness over the new settings: the panel icon
  appears, a pointer click on it shows the terminal and it leaves the top bar
  cleanly; the resize shortcuts step the size while focused and leave a
  hidden terminal alone; the appearance settings show up as Ghostty flags
  before `--config-file`; and a connector that is not present still places
  the terminal. Writing it surfaced that `<Super><Alt>Up` and `Down` are the
  shell's own overview shortcuts, now said where the shortcuts are set.
- Fixed two environment assumptions in the headless harness: it read the
  translated `State:` label from `gnome-extensions`, which fails on a
  non-English system, and it measured the workspace switch against the
  default wallpaper, which is dark when the JXL does not decode in a
  headless session. Locale is now pinned to C and the background is a solid
  white colour.
- Checked the appearance flags against Ghostty 1.4.0: the command line beats
  the user config and loses to the file passed with `--config-file`,
  `gtk-tabs-location` takes `top` or `bottom` only, the bottom tab bar does
  show on a window with no decoration, and an unknown theme name is ignored
  instead of fatal. Noted the case sensitivity where the theme is set.
- Kept the parked window id across screen locks so unlock re-adopts the quick
  terminal instead of another window of the same Ghostty process, whether
  parked visible or hidden.
- Updated the testing guide to cover both visible and hidden multi-window
  lock/unlock checks.

## 2026-12-23

- Audited the source for quality, security and waste, and recorded what the
  audit found on the pages that own each subject rather than in a report
  nobody reads.
- Documented on decision record 0010 that a value written into the generated
  config file has to be one line, after finding that a theme name carrying a
  newline wrote a directive of its own into it. `command` is one of the
  directives Ghostty takes and it is the program the terminal runs, so the
  two theme names and the CSS path are now checked and a value that is not
  one line is dropped whole. The settings are strings in the schema, which
  dconf hands to anything in the session, so the closed list the preferences
  offer is not where this could be settled. Five unit tests cover it.
- Documented on the same record that appearance writes are gathered over
  120 ms and that the reload signal only goes out when the text changed, as
  fifteen keys reach the file and a slider writes its key on every step.
- Noted here, so nobody chases them again, the four suspicions the audit
  raised and then refuted by measuring: 30 concurrent `ReloadConfig` calls
  over D-Bus peak at one `ghostty +show-config` process rather than thirty;
  `Gio._promisify` is idempotent on GJS 1.90.2, so calling it per use was
  waste and not a fault; a launch that fails is already caught and logged;
  and `disable()` cannot be caught holding a null `settings`, because
  optional chaining does not evaluate the arguments of a call it skips.
- Took the npm security fixes in the ESLint chain, all of them development
  only: the extension declares no runtime dependencies at all.
- Added decision record 0012 on extending the menu a tab opens, which
  Ghostty ships with one item in it, by replacing the interface resource the
  window is built from. The record carries the measurements the approach
  rests on, including the one that settles whether GTK really reads the
  replacement: renaming the menu's id in it makes GTK fail to build the
  window and name that id, which it can only have learnt from the file the
  extension wrote.
- Noted on the same record which actions are left out and why, so nobody
  adds them back: closing a tab, because Ghostty publishes a context action
  for the clicked tab where it needs one and has none for closing, so the
  menu would close the selected tab instead; and moving a tab, because there
  is no action at all, only the keybinds.
- Moved the tab overview off `ctrl+shift+d`, which GTK claims: pressing it
  again to put the overview away brings up `Do you want to use GTK
  Inspector?` instead, since Ghostty answers its keybinds on a terminal
  surface and the open overview is not one. Seen in a screenshot, not
  guessed. `ctrl+shift+g` is free in Ghostty's 74 defaults and GTK has no
  claim on it, so a second press now does nothing at all, and Escape is what
  closes the overview. Said so in the preferences and the docs, which had
  never mentioned how to get out of it.
- Taught the harness to press keys at Ghostty rather than only at the shell,
  which took finding out why none ever arrived: a headless shell keeps
  Clutter's key focus on its own overview chrome, and that takes every key
  before a Wayland client is offered one. Compositor keybindings fire
  regardless, which is why this had gone unnoticed. With
  `global.stage.set_key_focus(null)` the overview shortcut can be pressed
  for real and the screen measured, which is the only witness there is: the
  overview is drawn inside Ghostty and the shell is told nothing about it.
- Gave up on `<Control>grave` as the default shortcut, which cannot be typed
  on a Spanish keyboard at all: the key next to the 1 is masculine there and
  grave exists only as a dead key. `<Control>Escape` instead, on every layout
  and left alone by GNOME, which takes Alt, Ctrl+Alt and Super+Shift with
  Escape but not Control on its own.
- Stopped the capture dialog taking Escape and Backspace whatever the
  modifiers, which is what had kept `Ctrl+Escape` from ever being set: on
  their own they still cancel and clear, and modified they are combinations
  like any other. Measured first: `Gtk.accelerator_valid` accepts both.
- Corrected the claim that ddterm answers to `<Control>Escape`. Read out of
  its installed schema, its default is `F12`.
- Cut the tab menu down to what one tab is about after seeing it in use: the
  four splits went, since the button beside the new tab one opens all four
  from the same bar, and the Ghostty configuration went with them. In their
  place, Preferences, which is the first item here pointing at no Ghostty
  action at all. Decision record 0012 carries the reasoning and the
  measurements, including why ddterm can do this plainly and this cannot.
- Pinned `wait-after-command` off in `quick-terminal.conf` for that item.
  Measured: with it on the window running the command stays, and a second
  window of this process has no decoration and no way to close it.
- Documented on the configuration page that the panel menu now closes a tab
  and renames one, and that closing takes a parameter Ghostty will not
  default for us: registered with a string, it does nothing at all when
  activated without one. The mode sent is `this`, the tab that is selected,
  which is the right tab for a menu acting on the window as a whole.
- Recorded here a translation defect the work uncovered, since it was silent
  and would have bitten any string: the template was generated with
  `--omit-header`, which leaves xgettext with no charset to write in and
  drops every non-ASCII character out of the strings themselves. A tooltip
  mentioning GLib came out with the apostrophe gone, so its msgid no longer
  matched the source and gettext would have answered in English for ever,
  with the catalogues checking out clean because both sides carried the same
  mangled text. The template is now generated with a header that is thrown
  away afterwards.
- Split the preferences into four pages, Terminal, Tabs, Appearance and
  Shortcuts, and laid the configuration page out the same way. The rows for
  the grow and shrink shortcuts are gone; the keys stay, and a combination
  they hold is still reported as taken.
- Documented that the preferences stay above the terminal while it is on
  screen. They cannot be made its transient, being opened by GNOME in a
  process of their own, so the shell restacks them instead.
- Changed three defaults: the terminal opens at 80 percent, the tab bar sits
  at the bottom instead of following the Ghostty config, and the panel icon
  is on. The readme also still named the old tab overview shortcut.
- Cut the panel menu down to a Show switch, Preferences and About Ghostty,
  and added closing the tab, copy and paste to the tab menu. Updated decision
  record 0012 with how a click selects the tab it lands on.
- Added the keybinds Ghostty answers to, for tabs, splits and text, to the
  Shortcuts page, and rewrote that part of the configuration page. Updated
  decision record 0012 with the script that keeps the tab menu's variable from
  the programs in the terminal.
