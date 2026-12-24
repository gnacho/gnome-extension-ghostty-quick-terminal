// Unit tests for the pure modules. Run with: gjs -m tests/run.js
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import System from 'system';
import {
    clampFraction,
    handleRect,
    hiddenState,
    sameRect,
    sizePercentFromPointer,
    sizePercentFromRect,
    spanPercentFromRect,
    stepPercent,
    targetRect,
} from '../src/lib/geometry.js';
import {formatArgs, parseArgs} from '../src/lib/extraArgs.js';
import {
    KEYBIND_GROUPS, effectiveKeybinds, keybindLines, keyFromTrigger, normalizeTrigger, parseKeybinds,
    triggerFromKey, validTrigger,
} from '../src/lib/keybinds.js';
import {runsItsOwnCommand, shellWrapper} from '../src/lib/shellWrapper.js';
import {appearanceConfig, chromeCss} from '../src/lib/appearance.js';
import {parseShowConfig, quickTerminalSettings, applyOverrides, DEFAULT_CONFIG} from '../src/lib/ghosttyConfig.js';
import {monitorLabel, resolveMonitor} from '../src/lib/monitors.js';
import {POPULAR, parseThemes, themeSections, themeValues} from '../src/lib/themes.js';
import {actionTarget} from '../src/lib/windowActions.js';
import {extendTabMenu, resourceOverlay, settingsItem, tabMenuSections} from '../src/lib/tabMenu.js';
import {
    conflictMessage,
    findConflict,
    humanizeKey,
    isScannableKey,
    KEY_BACKSPACE,
    KEY_ESCAPE,
    KEYBINDING_SCHEMAS,
    shortcutKeyAction,
} from '../src/lib/shortcutConflicts.js';
import {inhibitSystemShortcuts} from '../src/lib/systemShortcuts.js';

let failures = 0;
function eq(actual, expected, name) {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e) {
        print(`ok   ${name}`);
    } else {
        failures++;
        print(`FAIL ${name}\n     expected ${e}\n     got      ${a}`);
    }
}

const wa = {x: 0, y: 32, width: 1280, height: 768};

eq(clampFraction(40), 0.4, 'fraction from percent');
eq(clampFraction(5), 0.1, 'fraction clamps low');
eq(clampFraction(250), 1, 'fraction clamps high');
eq(clampFraction('x'), 0.8, 'fraction falls back on garbage');

eq(targetRect(wa, 'top', 0.4), {x: 0, y: 32, width: 1280, height: 307}, 'top rect');
eq(targetRect(wa, 'bottom', 0.4), {x: 0, y: 493, width: 1280, height: 307}, 'bottom rect');
eq(targetRect(wa, 'left', 0.5), {x: 0, y: 32, width: 640, height: 768}, 'left rect');
eq(targetRect(wa, 'right', 0.5), {x: 640, y: 32, width: 640, height: 768}, 'right rect');
eq(targetRect(wa, 'center', 0.5), {x: 320, y: 224, width: 640, height: 384}, 'center rect');
eq(targetRect(wa, 'bogus', 0.4), targetRect(wa, 'top', 0.4), 'unknown position acts as top');
eq(targetRect(wa, 'top', 0.4, 1, 'center'), targetRect(wa, 'top', 0.4), 'a full span is the old behaviour');
eq(targetRect(wa, 'top', 0.4, 0.5), {x: 320, y: 32, width: 640, height: 307}, 'half a span is centered');
eq(targetRect(wa, 'top', 0.4, 0.5, 'start'), {x: 0, y: 32, width: 640, height: 307}, 'start hugs the left');
eq(targetRect(wa, 'top', 0.4, 0.5, 'end'), {x: 640, y: 32, width: 640, height: 307}, 'end hugs the right');
eq(targetRect(wa, 'bottom', 0.4, 0.5, 'end'), {x: 640, y: 493, width: 640, height: 307}, 'the span works from the bottom too');
eq(targetRect(wa, 'left', 0.5, 0.5, 'start'), {x: 0, y: 32, width: 640, height: 384}, 'a side terminal spans vertically');
eq(targetRect(wa, 'right', 0.5, 0.5, 'end'), {x: 640, y: 416, width: 640, height: 384}, 'end is the bottom on a side');
eq(targetRect(wa, 'left', 0.5, 0.5, 'bogus'), targetRect(wa, 'left', 0.5, 0.5, 'center'), 'an unknown alignment centers');
eq(targetRect(wa, 'center', 0.5, 0.5, 'start'), targetRect(wa, 'center', 0.5), 'a centered terminal ignores the span');
// Maximized is this, for every position: the whole work area.
for (const position of ['top', 'bottom', 'left', 'right', 'center']) {
    eq(targetRect(wa, position, 1, 1), {x: wa.x, y: wa.y, width: wa.width, height: wa.height},
        `maximized fills the work area from the ${position}`);
}
eq(handleRect(wa, targetRect(wa, 'top', 0.4, 0.5, 'end'), 'top'),
    {x: 640, y: 335, width: 640, height: 8, axis: 'vertical'}, 'the handle follows a partial span');
eq(spanPercentFromRect(wa, targetRect(wa, 'top', 0.4, 0.5, 'end'), 'top'), 50, 'a dragged span reads back');
eq(spanPercentFromRect(wa, targetRect(wa, 'left', 0.5, 0.75, 'start'), 'left'), 75, 'a side span reads back');
eq(spanPercentFromRect(wa, targetRect(wa, 'top', 0.4), 'top'), 100, 'a full width reads as 100');
eq(spanPercentFromRect({x: 0, y: 0, width: 0, height: 0}, wa, 'top'), 100, 'an empty work area reads as 100');

const rect = {x: 0, y: 32, width: 1280, height: 307};
eq(hiddenState('top', rect), {x: 0, y: -307, opacity: 255}, 'hidden above the top');
eq(hiddenState('bottom', rect), {x: 0, y: 307, opacity: 255}, 'hidden below the bottom');
eq(hiddenState('left', rect), {x: -1280, y: 0, opacity: 255}, 'hidden left');
eq(hiddenState('right', rect), {x: 1280, y: 0, opacity: 255}, 'hidden right');
eq(hiddenState('center', rect), {x: 0, y: 0, opacity: 0}, 'center fades');

eq(sameRect(rect, {...rect}), true, 'same rect');
eq(sameRect(rect, {...rect, height: 1}), false, 'different rect');

eq(handleRect(wa, targetRect(wa, 'top', 0.4), 'top'), {x: 0, y: 335, width: 1280, height: 8, axis: 'vertical'}, 'top handle rect');
eq(handleRect(wa, targetRect(wa, 'bottom', 0.4), 'bottom'), {x: 0, y: 489, width: 1280, height: 8, axis: 'vertical'}, 'bottom handle rect');
eq(handleRect(wa, targetRect(wa, 'left', 0.5), 'left'), {x: 636, y: 32, width: 8, height: 768, axis: 'horizontal'}, 'left handle rect');
eq(handleRect(wa, targetRect(wa, 'right', 0.5), 'right'), {x: 636, y: 32, width: 8, height: 768, axis: 'horizontal'}, 'right handle rect');
eq(handleRect(wa, targetRect(wa, 'center', 0.5), 'center'), {x: 320, y: 604, width: 640, height: 8, axis: 'vertical'}, 'center handle rect');
eq(handleRect(wa, targetRect(wa, 'top', 1), 'top'), {x: 0, y: 792, width: 1280, height: 8, axis: 'vertical'}, 'top handle clamps inside work area at 100%');
eq(handleRect(wa, targetRect(wa, 'bottom', 1), 'bottom'), {x: 0, y: 32, width: 1280, height: 8, axis: 'vertical'}, 'bottom handle clamps inside work area at 100%');

eq(sizePercentFromPointer(wa, 'top', 100, 32 + 384), 50, 'pointer percent top');
eq(sizePercentFromPointer(wa, 'bottom', 100, 32 + 384), 50, 'pointer percent bottom');
eq(sizePercentFromPointer(wa, 'left', 320, 100), 25, 'pointer percent left');
eq(sizePercentFromPointer(wa, 'right', 960, 100), 25, 'pointer percent right');
eq(sizePercentFromPointer(wa, 'center', 640, 32 + 384 + 192), 50, 'pointer percent center');
eq(sizePercentFromPointer(wa, 'top', 100, 0), 10, 'pointer percent clamps low');
eq(sizePercentFromPointer(wa, 'top', 100, 999), 100, 'pointer percent clamps high');

eq(sizePercentFromRect(wa, {x: 0, y: 32, width: 1280, height: 384}, 'top'), 50, 'rect percent top');
eq(sizePercentFromRect(wa, {x: 0, y: 32, width: 320, height: 768}, 'left'), 25, 'rect percent left');
eq(sizePercentFromRect(wa, {x: 0, y: 32, width: 1280, height: 10}, 'top'), 10, 'rect percent clamps low');

eq(stepPercent(40, 5), 45, 'one step up');
eq(stepPercent(40, -5), 35, 'one step down');
eq(stepPercent(98, 5), 100, 'stepping up stops at the top');
eq(stepPercent(12, -5), 10, 'stepping down stops at the bottom');
eq(stepPercent(100, 5), 100, 'already at the top');
eq(stepPercent(10, -5), 10, 'already at the bottom');

const screens = {
    screen: 'primary',
    primary: 0,
    pointer: 1,
    focused: 2,
    connectors: ['eDP-1', 'DP-1', 'HDMI-1'],
};

eq(resolveMonitor('config', screens), 0, 'config follows the primary screen');
eq(resolveMonitor('config', {...screens, screen: 'pointer'}), 1, 'config follows the pointer screen');
eq(resolveMonitor('focused', screens), 2, 'focused window monitor');
eq(resolveMonitor('primary', screens), 0, 'forced primary');
eq(resolveMonitor('pointer', screens), 1, 'forced pointer');
eq(resolveMonitor('HDMI-1', screens), 2, 'connector by name');
eq(resolveMonitor('DP-9', screens), 0, 'unknown connector falls back to the config');

// Two identical monitors share a display name, so the connector is not
// decoration: it is the only thing telling them apart.
eq(monitorLabel('Mi Monitor', 'DP-1'), 'Mi Monitor (DP-1)', 'an output is named as the desktop names it');
eq(monitorLabel(null, 'DP-1'), 'DP-1', 'an output with no name is its connector');
eq(monitorLabel('', 'HDMI-1'), 'HDMI-1', 'an empty name is no name');

// Ghostty's menu. A window publishes its actions on the bus and Mutter keeps
// the address, so the only thing worth testing here is that a window which
// has not published them is reported as having none rather than crashing a
// menu item.
const gtkWindow = {
    get_gtk_unique_bus_name: () => ':1.42',
    get_gtk_window_object_path: () => '/is/abn/GhosttyQuickTerminal/window/1',
};
eq(actionTarget(gtkWindow),
    {name: ':1.42', path: '/is/abn/GhosttyQuickTerminal/window/1'},
    'a GTK window says where its actions are');
eq(actionTarget(null), null, 'no window, no actions');
eq(actionTarget({}), null, 'a window that is not a GTK application has none');
eq(actionTarget({get_gtk_unique_bus_name: () => ':1.42', get_gtk_window_object_path: () => null}),
    null, 'half an address is no address');
eq(resolveMonitor('focused', {...screens, focused: -1}), 0, 'no focused window falls back to the config');
eq(resolveMonitor('focused', {...screens, focused: 7}), 0, 'out of range index falls back to the config');
eq(resolveMonitor('config', {...screens, primary: 9, pointer: 9}), 0, 'a broken config lands on the first monitor');
eq(resolveMonitor('DP-1', {screen: 'primary', primary: 0, pointer: 0, focused: 0, connectors: []}), 0, 'no monitors at all');

// The appearance file. Lines are checked one by one so the comment header
// is free to change without the tests caring.
const lines = settings => appearanceConfig(settings).trim().split('\n')
    .filter(line => !line.startsWith('#'));

eq(lines(), [], 'by default the file says nothing about the tab bar');
eq(lines({tabBar: 'bottom'}),
    ['gtk-tabs-location = bottom', 'window-show-tab-bar = auto'], 'tab bar at the bottom');
eq(lines({tabBar: 'top'}),
    ['gtk-tabs-location = top', 'window-show-tab-bar = auto'], 'tab bar at the top');
eq(lines({tabBar: 'top', tabBarAlways: true}),
    ['gtk-tabs-location = top', 'window-show-tab-bar = always'],
    'a single tab keeps the bar when asked');
eq(lines({tabBar: 'hidden'}), ['window-show-tab-bar = never'],
    'hidden is about showing the bar, not about where it sits');
eq(lines({tabBar: 'hidden', tabBarAlways: true}), ['window-show-tab-bar = never'],
    'a hidden bar ignores the single tab switch');
// Where the bar sits and whether it shows with a single tab are two
// Ghostty settings, so leaving the first to Ghostty no longer silences the
// second. It used to, and that is what left a window with one tab and no
// title bar with no button for a new tab anywhere on it.
eq(lines({tabBar: 'config', tabBarAlways: false}), [],
    'the Ghostty config keeps the tab bar to itself');
eq(lines({opacity: 0.9}).at(-1), 'background-opacity = 0.9', 'opacity is written');
eq(lines({opacity: 0}).at(-1), 'background-opacity = 0.1', 'opacity clamps to visible');
eq(lines({opacity: 4}).at(-1), 'background-opacity = 1', 'opacity clamps to opaque');
eq(lines({opacity: 0.8333}).at(-1), 'background-opacity = 0.83', 'opacity rounds to two digits');
eq(lines({opacity: 'x'}).at(-1), 'background-opacity = 1', 'garbage opacity falls back to opaque');
eq(lines({theme: 'Catppuccin Mocha'}).at(-1), 'theme = Catppuccin Mocha', 'theme is written');
eq(lines({theme: '   '}), lines(), 'a blank theme is left out');
eq(lines({tabBar: 'bottom', tabBarAlways: true, opacity: 0.95, theme: 'nord'}),
    ['gtk-tabs-location = bottom', 'window-show-tab-bar = always',
        'background-opacity = 0.95', 'theme = nord'],
    'every appearance key at once');
// The rest of the Ghostty settings the preferences mirror. Every one of them
// has a value that writes nothing, which is what keeps the Ghostty config the
// source of truth for anyone who never opens the dialog.
eq(lines({theme: 'nord', themeDark: 'Rose Pine'}),
    ['theme = light:nord,dark:Rose Pine'], 'a theme each way follows the system');
eq(lines({themeDark: 'Rose Pine'}), ['theme = Rose Pine'],
    'a dark theme on its own is just a theme');
eq(lines({theme: 'nord', themeDark: '  '}), ['theme = nord'],
    'a blank dark theme is no dark theme');
// A theme name is the only free text that reaches the file, and the file is
// read a line at a time: a name with a newline in it would write a directive
// of its own, `command` included, which is a program Ghostty runs. The
// settings are strings dconf hands out to anything in the session, so the
// name is checked rather than trusted and a name that is not one line is no
// name at all.
eq(lines({theme: 'nord\ncommand = /bin/sh -c id'}), [],
    'a theme name carrying a line of its own is dropped whole');
eq(lines({theme: 'nord', themeDark: 'x\ncommand = evil'}), ['theme = nord'],
    'a dark theme name carrying a line of its own leaves the light one alone');
eq(lines({theme: 'nord\rcommand = evil'}), [],
    'a carriage return is no more a theme name than a newline');
eq(lines({theme: 'no\u0000rd'}), [], 'a theme name with a null byte is dropped');
eq(lines({cssPath: '/run/x.css\ncommand = evil'})
    .some(l => l.startsWith('gtk-custom-css') || l.startsWith('command')), false,
'a CSS path that is not one line is left out');
eq(lines({windowTheme: 'system'}), ['window-theme = system'], 'the window theme is written');
eq(lines({windowTheme: 'nonsense'}), [], 'a window theme Ghostty has not is left out');
eq(lines({fontSize: 13}), ['font-size = 13'], 'the font size is written');
eq(lines({fontSize: 0}), [], 'no font size means the Ghostty config decides');
eq(lines({fontSize: 500}), ['font-size = 72'], 'the font size is capped');
eq(lines({fontSize: 'big'}), [], 'a font size that is not a number is left out');
eq(lines({padding: 8}), ['window-padding-x = 8', 'window-padding-y = 8'],
    'padding is written on both axes');
eq(lines({padding: 0}), ['window-padding-x = 0', 'window-padding-y = 0'],
    'no padding at all is a padding');
eq(lines({padding: -1}), [], 'minus one padding means the Ghostty config decides');
eq(lines({cursorStyle: 'bar'}), ['cursor-style = bar'], 'the cursor style is written');
eq(lines({cursorStyle: 'wedge'}), [], 'a cursor style Ghostty has not is left out');
eq(lines({cursorBlink: 'on'}), ['cursor-style-blink = true'], 'cursor blink on');
eq(lines({cursorBlink: 'off'}), ['cursor-style-blink = false'], 'cursor blink off');
eq(lines({cursorBlink: 'config'}), [], 'cursor blink left to the Ghostty config');
eq(lines({confirmClose: 'off'}), ['confirm-close-surface = false'], 'closing without asking');
eq(lines({confirmClose: 'config'}), [], 'closing left to the Ghostty config');

// The three settings that never reach Ghostty, because they describe the
// window the shell draws rather than the terminal inside it.
const fromGhostty = Object.freeze({position: 'left', autohide: true, animationMs: 150, screen: 'pointer'});
eq(applyOverrides(fromGhostty), fromGhostty, 'no override leaves the Ghostty config alone');
eq(applyOverrides(fromGhostty, {position: 'bottom'}).position, 'bottom', 'the position is overridden');
eq(applyOverrides(fromGhostty, {position: 'sideways'}).position, 'left',
    'a position that is not one falls back to the Ghostty config');
eq(applyOverrides(fromGhostty, {autohide: 'off'}).autohide, false, 'autohide turned off');
eq(applyOverrides(fromGhostty, {autohide: 'on'}).autohide, true, 'autohide turned on');
eq(applyOverrides({...fromGhostty, autohide: false}, {autohide: 'config'}).autohide, false,
    'autohide left to the Ghostty config');
eq(applyOverrides(fromGhostty, {animationMs: 0}).animationMs, 0, 'no animation is an animation');
eq(applyOverrides(fromGhostty, {animationMs: -1}).animationMs, 150,
    'minus one animation means the Ghostty config decides');
eq(applyOverrides(fromGhostty, {animationMs: 9000}).animationMs, 2000, 'the animation is capped');
eq(applyOverrides(fromGhostty, {position: 'top'}).screen, 'pointer',
    'overriding one setting leaves the others as Ghostty reported them');

eq(appearanceConfig().startsWith('#'), true, 'the file says who writes it');
eq(appearanceConfig().endsWith('\n'), true, 'the file ends in a newline');

const sample = `
# comment
font-family = JetBrains Mono
keybind = ctrl+shift+t=new_tab
keybind = super+grave=toggle_quick_terminal
quick-terminal-position = bottom
quick-terminal-autohide = true
quick-terminal-animation-duration = 0.35
quick-terminal-screen = mouse
title =
`;
const map = parseShowConfig(sample);
eq(map.get('keybind'), ['ctrl+shift+t=new_tab', 'super+grave=toggle_quick_terminal'], 'repeated keys accumulate');
eq(map.get('title'), [''], 'empty value parses');
eq(map.has('# comment'), false, 'comments skipped');
eq(quickTerminalSettings(map), {position: 'bottom', autohide: true, animationMs: 350, screen: 'pointer', shell: ''}, 'quick terminal settings');
eq(quickTerminalSettings(new Map()), DEFAULT_CONFIG, 'defaults when keys are absent');
eq(quickTerminalSettings(parseShowConfig('quick-terminal-position = diagonal\nquick-terminal-animation-duration = -1')),
    DEFAULT_CONFIG, 'invalid values fall back');
eq(quickTerminalSettings(parseShowConfig('quick-terminal-animation-duration = 0')).animationMs, 0, 'zero disables animation');
eq(quickTerminalSettings(parseShowConfig('quick-terminal-animation-duration = 9')).animationMs, 2000, 'duration is capped');

// Shortcut conflicts. The normalizer here stands in for GTK, which is not
// available in this runner: it only sorts the modifiers.
const sortMods = accel => {
    const mods = [...accel.matchAll(/<[^>]+>/g)].map(m => m[0]).sort().join('');
    return mods + accel.replace(/<[^>]+>/g, '');
};
const owners = [
    {label: 'Switch to workspace up', accelerators: ['<Control><Alt>Up']},
    {label: 'Shift overview down', accelerators: ['<Super><Alt>Down']},
    {label: 'Screenshot', accelerators: []},
];
eq(findConflict('<Control><Alt>bracketright', owners, sortMods), null, 'a free combination has no owner');
eq(findConflict('<Alt><Super>Down', owners, sortMods),
    {label: 'Shift overview down', accelerator: '<Super><Alt>Down'}, 'modifier order still matches');
eq(findConflict('', owners, sortMods), null, 'an unset shortcut conflicts with nothing');
eq(findConflict('<Control><Alt>Up', [{label: 'Empty', accelerators: undefined}], sortMods), null,
    'a schema key with no value is skipped');
eq(findConflict('<Control><Alt>Up', [{label: 'Blank', accelerators: ['']}], sortMods), null,
    'a cleared desktop shortcut is not an owner');
eq(humanizeKey('switch-to-workspace-up'), 'Switch to workspace up', 'key names read as actions');
eq(humanizeKey('size-inc'), 'Size inc', 'our own keys read the same way');
eq(humanizeKey(''), '', 'an empty key name stays empty');
eq(isScannableKey('screenshot'), true, 'editable keys are scanned');
eq(isScannableKey('screenshot-static'), false, 'vendor defaults are skipped');
eq(KEYBINDING_SCHEMAS.includes('org.gnome.shell.keybindings'), true, 'the shell schema is scanned');
eq(conflictMessage(null), '', 'no conflict says nothing');
eq(conflictMessage({label: 'Shift overview down', accelerator: '<Super><Alt>Down'}).startsWith('Shift overview down already uses'),
    true, 'the message names the owner');

// Escape and Backspace close the dialog and empty the setting when they
// arrive on their own, and are combinations like any other when they arrive
// with a modifier. Taking them either way is what kept Ctrl+Escape, a
// combination GNOME leaves free, from ever being set.
const CTRL = 1 << 2;
eq(shortcutKeyAction(KEY_ESCAPE, 0, true), 'cancel', 'a bare Escape cancels');
eq(shortcutKeyAction(KEY_BACKSPACE, 0, true), 'clear', 'a bare Backspace clears');
eq(shortcutKeyAction(KEY_ESCAPE, CTRL, true), 'set', 'Ctrl+Escape is a shortcut');
eq(shortcutKeyAction(KEY_BACKSPACE, CTRL, true), 'set', 'Ctrl+Backspace is a shortcut');
eq(shortcutKeyAction(0x074, CTRL, true), 'set', 'an ordinary combination is set');
eq(shortcutKeyAction(0xffe3, 0, false), 'ignore', 'a modifier alone is waited out');
eq(shortcutKeyAction(0xff09, CTRL, false), 'ignore', 'a combination GTK refuses is waited out');

// Capturing a combination the desktop already answers to only works while
// the compositor hands its own keys over, so the dialog asks for them and
// gives them back.
const inhibitCalls = [];
const fakeSurface = {
    inhibit_system_shortcuts: () => inhibitCalls.push('inhibit'),
    restore_system_shortcuts: () => inhibitCalls.push('restore'),
};
const fakeWidget = surface => ({get_root: () => ({get_surface: () => surface})});
const restore = inhibitSystemShortcuts(fakeWidget(fakeSurface));
eq(inhibitCalls, ['inhibit'], 'the dialog asks the compositor for the desktop keys');
restore();
eq(inhibitCalls, ['inhibit', 'restore'], 'and hands them back when it closes');
eq(inhibitSystemShortcuts(fakeWidget(null)), null, 'a window with no surface yet is left alone');
eq(inhibitSystemShortcuts(fakeWidget({})), null, 'a backend without the protocol is left alone');
eq(inhibitSystemShortcuts(null), null, 'no widget, nothing to ask for');

// The buttons in the tab bar, which are the only pointer route to a new tab
// and to the overview: GTK keeps them in a title bar this window has not.
eq(lines({tabBarButtons: true}).includes('gtk-titlebar-style = tabs'), true,
    'the buttons ask for the tab bar as the title bar');
eq(lines({tabBarButtons: false}).some(l => l.startsWith('gtk-titlebar-style')), false,
    'no buttons writes no title bar style');
eq(lines({tabBarButtons: true, tabBar: 'hidden'}).some(l => l.startsWith('gtk-titlebar-style')),
    false, 'a bar that is not drawn carries no buttons');
// The bar has to exist for a button in it to exist, so `always` is written
// whatever the location says, and only `hidden` silences it.
eq(lines({tabBar: 'config', tabBarAlways: true}).includes('window-show-tab-bar = always'),
    true, 'a single tab keeps the bar even with the location left to Ghostty');
eq(lines({tabBar: 'hidden', tabBarAlways: true}).includes('window-show-tab-bar = never'),
    true, 'hidden beats always');

// The CSS that hides what the tab bar brings along and a drop-down has no
// use for. Nothing to hide writes no file and so no line.
eq(chromeCss(), '', 'keeping both buttons writes no CSS at all');
eq(chromeCss({windowControls: true, mainMenu: true}), '',
    'asking for both of them explicitly writes no CSS either');
eq(chromeCss({windowControls: false}).includes('windowcontrols'), true,
    'hiding the window controls reaches windowcontrols');
eq(chromeCss({windowControls: false}).includes('menubutton'), false,
    'hiding the window controls leaves the menu button alone');
eq(chromeCss({mainMenu: false}).includes('box > menubutton'), true,
    'hiding the main menu reaches a menu button that is a child of a box');
// The dropdown that opens the splits is a menubutton too, and it lives
// inside `splitbutton` rather than directly inside a box. A selector that
// reached it would take the splits away with the menu.
eq(chromeCss({mainMenu: false}).includes('splitbutton'), false,
    'the splits dropdown is not named, so nothing claims it');
eq(chromeCss({mainMenu: false}).includes('windowcontrols'), false,
    'hiding the main menu leaves the window controls alone');
eq(chromeCss({windowControls: false, mainMenu: false}).split('tabbar').length - 1, 4,
    'hiding both writes both sets of rules');

// The path reaches the appearance file only when there is a file to point
// at, and with a `?` so a swept runtime directory is skipped, not an error.
eq(lines({cssPath: '/run/x.css'}).includes('gtk-custom-css = ?/run/x.css'), true,
    'a CSS file is pointed at from the appearance config');
eq(lines({cssPath: ''}).some(l => l.startsWith('gtk-custom-css')), false,
    'no CSS file means no line');

// The tab overview keybind, which only exists because Ghostty binds no key
// to it and the window has no title bar to click.
eq(lines({tabOverview: 'ctrl+shift+d'}).includes('keybind = ctrl+shift+d=toggle_tab_overview'),
    true, 'the overview keybind is written');
eq(lines({tabOverview: ''}).some(line => line.startsWith('keybind')), false,
    'no shortcut writes no keybind');
eq(lines({tabOverview: '  CTRL+Shift+D  '}).includes('keybind = ctrl+shift+d=toggle_tab_overview'),
    true, 'the combination is trimmed and lowered');
eq(lines({tabOverview: 'ctrl+shift+d=quit'}).some(line => line.startsWith('keybind')), false,
    'a combination carrying its own action is dropped');
eq(lines({tabOverview: 'ctrl+shift+d\nquit = true'}).some(line => line.startsWith('keybind')),
    false, 'a combination carrying another line is dropped');

// Themes. The listing carries a marker for where each one came from, and
// a name can have brackets of its own, which is the case worth pinning.
eq(parseThemes('Dracula (resources)\nNord (user)\n').join('|'), 'Dracula|Nord',
    'the source marker is stripped');
eq(parseThemes('Black Metal (Bathory) (resources)')[0], 'Black Metal (Bathory)',
    'a name keeps the brackets that belong to it');
eq(parseThemes('\n  \nNord (resources)\n').length, 1, 'blank lines are dropped');

const listing = ['Builtin Dark', 'Builtin Light', 'Aardvark', 'Dracula', 'Nord', 'Zebra'];
const sections = themeSections(listing);
eq(sections.map(s => s.key).join('|'), 'config|builtin|popular|all',
    'the groups are in order');
eq(sections[0].items[0], '', 'the Ghostty config leads as the empty value');
eq(sections[1].items.join('|'), 'Builtin Dark|Builtin Light',
    'what Ghostty signs is pinned');
eq(sections[2].items.join('|'), 'Dracula|Nord',
    'only the widely used ones that are installed are pinned');
eq(sections[3].items.join('|'), 'Aardvark|Zebra',
    'the rest keeps the order Ghostty listed it in');
eq(themeValues(sections).join('|'), '|Builtin Dark|Builtin Light|Dracula|Nord|Aardvark|Zebra',
    'the flat values follow the groups');
eq(themeSections(listing, 'Nord').map(s => s.key).includes('missing'), false,
    'a theme that is installed needs no group of its own');
const gone = themeSections(listing, 'Removed Theme');
eq(gone[gone.length - 1].items.join('|'), 'Removed Theme',
    'a theme that is gone is still offered so it is not dropped');
eq(themeSections([]).map(s => s.key).join('|'), 'config',
    'nothing listed leaves only the Ghostty config');
eq(themeSections(['Nord', 'Nord']).map(s => s.items.length).join('|'), '1|1',
    'a name listed twice is offered once');
eq(POPULAR.length > 0 && POPULAR.every(name => name.trim() === name), true,
    'the pinned names carry no stray spacing');

// The tab menu, which is Ghostty's own interface file with items added. The
// real file is read out of the installed binary, so the tests work on the
// shape that matters rather than on a copy of it.
const SETUP = '<signal name="setup-menu" handler="setup_tab_menu"/>';
const UI = `<interface><template class="GhosttyWindow">${SETUP}</template>` +
    '<menu id="tab_context_menu"><item><attribute name="label" translatable="yes">' +
    'Change Tab Title\u2026</attribute><attribute name="action">' +
    'win.prompt-context-tab-title</attribute></item></menu></interface>';
const UUID = 'ghostty-quick-terminal@abn.is';
const extended = extendTabMenu(UI, text => text, UUID);
eq(extended.includes('win.prompt-context-tab-title'), true,
    'the item Ghostty ships is still there');
eq(extended.indexOf('Change Tab Title') < extended.indexOf('New Tab'), true,
    'what Ghostty ships stays at the top, where its users look for it');
eq(tabMenuSections(UUID).flat().every(({action}) => extended.includes(`>${action}<`)), true,
    'every action is written');
eq(extended.includes('<attribute name="action">win.close-tab</attribute><attribute name="target">this</attribute>'), true,
    'closing a tab says which tabs, since Ghostty takes no default from us');
eq(extended.includes(`${SETUP}<signal name="setup-menu" handler="adw_tab_view_set_selected_page"/>`), true,
    'the clicked tab is selected first, which is the one those items act on');
const unselecting = extendTabMenu(UI.replace(SETUP, ''), text => text, UUID);
eq(['win.close-tab', 'win.copy', 'win.paste', 'adw_tab_view'].some(a => unselecting.includes(a)), false,
    'with no way to select the clicked tab, nothing that would act on another one');
eq(unselecting.includes('win.new-tab'), true, 'and the rest of the menu stays');
eq(extended.includes('move-tab'), false, 'nothing points at an action Ghostty does not have');
eq(extended.includes('win.split-right'), false,
    'no splits: the button beside the new tab one already opens all four');
eq(extended.includes('app.open-config') || extended.includes('app.reload-config'), false,
    'and no Ghostty configuration, which is not what one tab is about');
// The one item carrying a parameter, and the only way out of Ghostty's own
// actions into the shell.
eq(extended.includes('<attribute name="target" type="as">'), true,
    'the command is typed, since a menu carries a plain string unless told otherwise');
eq(extended.includes(`'-e','gnome-extensions','prefs','${UUID}'`), true,
    'and it is Ghostty\u2019s own command line, the command taken as it is after -e');
eq(tabMenuSections(UUID).flat().filter(item => item.argv !== undefined).length, 1,
    'one item runs a command and the rest are actions Ghostty already has');
eq(tabMenuSections(null).flat().some(item => item.argv !== undefined), false,
    'with no extension to open, the item that opens it is not written');
eq(tabMenuSections('a b; rm -rf /').flat().some(item => item.argv !== undefined), false,
    'a name that is not one the extension system allows loses the item, not the menu');
eq(extendTabMenu(UI, text => text, "o'brien").includes('new-window-command'), false,
    'a quote in a name never reaches the command line, the name is refused first');
eq(settingsItem(UUID).argv[0], '-e',
    'the command comes after -e, where Ghostty stops reading its own options');
eq(extendTabMenu(extended), extended,
    'a file that already carries the items is left alone');
eq(extendTabMenu('<interface><template class="GhosttyWindow"/></interface>'), null,
    'a file without the menu is refused rather than guessed at');
eq(extendTabMenu(null), null, 'nothing to patch is refused too');
eq(extendTabMenu(UI, text => text === 'New Tab' ? 'Nueva pestaña' : text)
    .includes('Nueva pestaña'), true, 'the labels go through gettext');
eq(extendTabMenu(UI, () => 'a & b <c>').includes('a &amp; b &lt;c&gt;'), true,
    'a label is escaped, since a translation is text and this is XML');
const translatable = text => (text.match(/translatable=/g) ?? []).length;
eq(translatable(extended), translatable(UI),
    'the added labels leave nothing for GTK to look up in Ghostty\u2019s catalogue');
eq(extendTabMenu('<menu id="tab_context_menu"><item/>'), null,
    'a menu that is never closed is left alone rather than cut in half');
eq(resourceOverlay('/com/x/window.ui', '/run/x.ui'), '/com/x/window.ui=/run/x.ui',
    'the overlay names the resource and the file that replaces it');
eq(resourceOverlay('/com/x/window.ui', '/run/a:b.ui'), null,
    'a path with a colon cannot be expressed, since GIO reads colons as a list');
eq(resourceOverlay('', '/run/x.ui'), null, 'no resource, no overlay');

// Keybinds inside the terminal.
const LISTED = parseKeybinds([
    'keybind = ctrl+==increase_font_size:1', 'keybind = ctrl++=increase_font_size:1',
    'keybind = copy=copy_to_clipboard:mixed', 'keybind = ctrl+shift+c=copy_to_clipboard',
    'keybind = ctrl+shift+t=new_tab', 'keybind = alt+digit_1=goto_tab:1', 'keybind = alt+1=goto_tab:1',
    'keybind = super+ctrl+[=goto_split:previous', 'keybind = performable:ctrl+shift+v=paste_from_clipboard',
    'keybind = ctrl+enter=toggle_fullscreen', 'keybind = ctrl+a>n=new_window', 'nonsense', '',
].join('\n'));
eq(LISTED.length, 11, 'every keybind Ghostty lists is read and nothing else');
eq(LISTED[0], {trigger: 'ctrl+=', action: 'increase_font_size:1'}, 'the equals sign is a key too');
eq(LISTED[1].trigger, 'ctrl++', 'and so is the plus sign');
eq(LISTED[8].trigger, 'ctrl+shift+v', 'a prefix is not part of the combination');
for (const trigger of ['ctrl+shift+t', 'ctrl++', 'ctrl+=', 'alt+1', 'f12', 'ctrl+ñ', 'shift+insert', 'ctrl+arrow_up'])
    eq(validTrigger(trigger), true, `${trigger} can be a shortcut`);
for (const trigger of ['', 'c', 'shift+a', 'ctrl', 'ctrl+', 'ctrl+foo', 'ctrl+a>b', 'ctrl+shift+g=quit',
    'ctrl+a\nkeybind = x', 'hyper+a', 'ctrl+ctrl+a', 'enter', 'f25'])
    eq(validTrigger(trigger), false, `${JSON.stringify(trigger)} is refused`);
eq(normalizeTrigger('Super+Ctrl+digit_1'), 'ctrl+super+1', 'one spelling per combination');
eq(triggerFromKey({name: 't', character: 't', mods: ['shift', 'ctrl']}), 'ctrl+shift+t', 'a letter');
eq(triggerFromKey({name: 'Page_Up', mods: ['ctrl']}), 'ctrl+page_up', 'a named key');
eq(triggerFromKey({name: 'F5', mods: []}), 'f5', 'a function key needs no modifier');
eq(triggerFromKey({name: 'a', character: 'a', mods: []}), null, 'a letter alone is typing');
eq(triggerFromKey({name: 'Control_L', mods: ['ctrl']}), null, 'a modifier alone is not one yet');
for (const trigger of ['ctrl+shift+t', 'ctrl++', 'ctrl+page_up', 'f5', 'ctrl+numpad_add']) {
    const {mods, name = '', character = ''} = keyFromTrigger(trigger);
    eq(triggerFromKey({name, character, mods}), trigger, `${trigger} survives the way there and back`);
}
eq(keybindLines({}, LISTED), [], 'nothing chosen, nothing written');
eq(keybindLines({new_tab: 'ctrl+shift+y'}, LISTED),
    ['keybind = ctrl+shift+t=unbind', 'keybind = ctrl+shift+y=new_tab'], 'the new one replaces the old one');
eq(keybindLines({new_tab: ''}, LISTED), ['keybind = ctrl+shift+t=unbind'], 'an action can be left with none');
eq(keybindLines({new_tab: 'c'}, LISTED), [], 'half a combination changes nothing');
eq(keybindLines({nothing_known: 'ctrl+y'}, LISTED), [], 'nor does an action that is not offered');
eq(keybindLines({'copy_to_clipboard:mixed': 'ctrl+shift+y'}, LISTED),
    ['keybind = ctrl+shift+c=unbind', 'keybind = ctrl+shift+y=copy_to_clipboard:mixed'],
    'the copy key of a keyboard is left alone');
eq(keybindLines({new_tab: 'alt+1'}, LISTED).filter(line => line.endsWith('unbind')).length, 3,
    'both spellings of a taken combination are let go');
eq(keybindLines({}, LISTED, 'ctrl+shift+g'), ['keybind = ctrl+shift+g=toggle_tab_overview'], 'the overview adds one');
eq(keybindLines({}, LISTED, 'c'), [], 'and not while it is half typed');
const swapped = effectiveKeybinds({new_tab: 'ctrl+shift+c'}, LISTED);
eq(swapped.filter(bind => bind.action === 'copy_to_clipboard:mixed'), [], 'an action whose combination was taken has none');
eq(swapped.filter(bind => bind.action === 'new_tab').map(bind => bind.trigger), ['ctrl+shift+c'], 'the taker has it');
eq(swapped.some(bind => bind.trigger === 'ctrl+enter'), false, 'what the quick terminal unbinds is not shown');
const offered = KEYBIND_GROUPS.flatMap(group => group.actions.map(({action}) => action));
eq(new Set(offered).size, offered.length, 'no action is offered twice');

// Extra arguments.
for (const args of [[], ['--font-size=12'], ['--title=my terminal', '-e', 'sh', '-c', "echo 'a  b'"], ['']])
    eq(parseArgs(formatArgs(args)), args, `${JSON.stringify(args)} survives being shown and applied`);
eq(formatArgs(['--font-size=12', '--maximize']), '--font-size=12 --maximize', 'no quotes where none are needed');
eq(parseArgs('--title="my terminal'), null, 'a quote left open is reported, not taken as no arguments');

// The script in front of the shell.
eq(shellWrapper('/usr/bin/fish').name, 'fish', 'the script is named after the shell');
eq(shellWrapper('direct:/bin/zsh').script.endsWith('unset G_RESOURCE_OVERLAYS\nexec /bin/zsh "$@"\n'), true, 'it forgets the variable and becomes the shell');
for (const command of ['', undefined, 'fish', '/bin/sh -c x', '/opt/my shell', '/bin/$(x)', '/bin/'])
    eq(shellWrapper(command), null, `${command} is left as it is`);
eq(runsItsOwnCommand(['--font-size=12', '-e', 'htop']), true, 'a command in the extra arguments stands');
eq(runsItsOwnCommand(['--command=zsh']), true, 'however it is given');
eq(runsItsOwnCommand(['--font-size=12']), false, 'other arguments are not one');
eq(appearanceConfig({shellPath: '/run/x/fish'}).includes('\ncommand = direct:/run/x/fish\n'), true, 'the shell reaches the config');
eq(appearanceConfig({shellPath: '/run/x y/fish'}).includes('command ='), false, 'a path with a space does not');

const takenByShell = {label: 'X', accelerator: 'a', unreachable: true};
eq(conflictMessage(takenByShell).includes('would not reach'), true, 'what the shell holds is said to be out of reach');

// The config watcher, on a directory of its own.
const configHome = GLib.dir_make_tmp('gqt-XXXXXX');
GLib.setenv('XDG_CONFIG_HOME', configHome, true);
const {ConfigWatcher, binaryStamp} = await import('../src/lib/ghostty.js');
let noticed = 0;
const watcher = new ConfigWatcher(() => noticed++);
const sleep = ms => new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    resolve();
    return GLib.SOURCE_REMOVE;
}));
async function notices(change, name) {
    noticed = 0;
    change();
    await sleep(1200);
    eq(noticed > 0, true, name);
}
const at = (...parts) => GLib.build_filenamev([configHome, 'ghostty', ...parts]);
const put = (path, text) => GLib.file_set_contents(path, text);
await notices(() => GLib.mkdir(at(), 0o700), 'the config directory appearing is noticed');
await notices(() => put(at('config'), 'a = 1'), 'so is a file in it');
await notices(() => GLib.mkdir(at('config.d'), 0o700), 'and config.d appearing');
await notices(() => put(at('config.d', 'x'), 'a = 1'), 'and a file in a config.d that came later');
await notices(() => {
    for (const path of [at('config.d', 'x'), at('config.d'), at('config'), at()])
        Gio.File.new_for_path(path).delete(null);
}, 'and the directory going');
await notices(() => GLib.mkdir(at(), 0o700), 'and coming back');
await notices(() => put(at('config'), 'a = 2'), 'and what is written in the new one');
noticed = 0;
put(GLib.build_filenamev([configHome, 'other']), 'x');
await sleep(1200);
eq(noticed, 0, 'what other programs keep next to it is not');
watcher.destroy();

const program = GLib.build_filenamev([configHome, 'program']);
put(program, 'one');
const before = binaryStamp(program);
eq(binaryStamp(program), before, 'the same binary reads the same');
put(program, 'two');
eq(binaryStamp(program) === before, false, 'one put in its place does not');
GLib.spawn_command_line_sync(`rm -r ${configHome}`);

print(failures === 0 ? 'all tests passed' : `${failures} failure(s)`);
System.exit(failures === 0 ? 0 : 1);
