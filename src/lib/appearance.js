// Ghostty configuration for the look of the drop-down window. No GNOME
// imports, unit tested.

// Where Ghostty can put the tab bar. Left and right are missing because
// Ghostty has no such thing: `gtk-tabs-location` takes top, bottom and
// hidden. `config` writes nothing at all and leaves the Ghostty config to
// say, which is the default.
export const TAB_BARS = ['config', 'hidden', 'top', 'bottom'];

// Ghostty's own vocabulary, with `config` added in front to mean the file
// says nothing and the user's own config decides.
export const CURSOR_STYLES = ['config', 'block', 'bar', 'underline', 'block_hollow'];
export const WINDOW_THEMES = ['config', 'auto', 'system', 'light', 'dark', 'ghostty'];
export const TRISTATE = ['config', 'on', 'off'];

const MIN_OPACITY = 0.1;
const MAX_FONT_SIZE = 72;
const MAX_PADDING = 200;

function clampOpacity(value) {
    const n = Number(value);
    if (!Number.isFinite(n))
        return 1;
    return Math.min(1, Math.max(MIN_OPACITY, Math.round(n * 100) / 100));
}

// These keys reach Ghostty as a config file of their own rather than as
// command line flags, because a reload re-reads the files but re-applies the
// command line the process was started with, so a change made while the
// terminal is open would not show until it was restarted. The file is passed
// before the pinned one, which therefore still wins, and after the user's own
// config, which therefore still loses.
// An `opacity` of null and an empty `theme` keep whatever the user
// configured.
// A theme for each system preference rather than one for both, which is
// Ghostty's own `light:a,dark:b` syntax. One name on its own stays one name.
// The buttons that come along when the tab bar stands in for the title bar
// and which a drop-down has no use for. Ghostty has no setting for either:
// its `GtkWindowControls` carry no `decoration-layout` of their own, so they
// follow the GNOME one, and the main menu button is a plain widget in the
// bar. `gtk-custom-css` is the only way to reach them.
// The selectors are narrow on purpose. The main menu button is a direct
// child of a box, while the dropdown that opens the splits is a child of
// `splitbutton`, so `box > menubutton` takes the first and leaves the
// second. Nothing here hides a node outright, because GTK CSS has no
// `display`: opacity with every size collapsed is as far as it goes. The
// icon size is 1px rather than 0, because GTK looks an icon up by size and
// asserts on a size of zero, which it reports as two CRITICALs per reload.
const WINDOW_CONTROLS_CSS = `tabbar windowcontrols {
  opacity: 0;
  min-width: 0;
  margin: 0;
  padding: 0;
}
tabbar windowcontrols button {
  min-width: 0;
  min-height: 0;
  padding: 0;
  margin: 0;
  border: 0;
  -gtk-icon-size: 1px;
}`;

const MAIN_MENU_CSS = `tabbar box > menubutton {
  opacity: 0;
  min-width: 0;
  margin: 0;
  padding: 0;
}
tabbar box > menubutton > button {
  min-width: 0;
  min-height: 0;
  padding: 0;
  margin: 0;
  border: 0;
  -gtk-icon-size: 1px;
}`;

// Empty means there is nothing to hide and so no file to write, which is
// what keeps `gtk-custom-css` out of the appearance file by default.
export function chromeCss({windowControls = true, mainMenu = true} = {}) {
    const blocks = [];
    if (!windowControls)
        blocks.push(WINDOW_CONTROLS_CSS);
    if (!mainMenu)
        blocks.push(MAIN_MENU_CSS);
    if (blocks.length === 0)
        return '';
    return `/* Written by the Ghostty quick terminal extension. */\n${blocks.join('\n')}\n`;
}

// Ghostty reads its config one line at a time, so a value carrying a
// newline is not a value: everything past it is read as a directive of its
// own, and one of the directives it takes is `command`, the program the
// terminal runs. The settings are strings any process in the session can
// write through dconf, so the ones that are free text are checked here
// rather than trusted. A value that cannot be written as one line is
// dropped whole: a theme nobody asked for is a surprise, a line nobody
// wrote is something worse.
// Read character by character rather than by regular expression, which for
// control characters is a thing linters ask about and readers misread.
function oneLine(value) {
    const text = String(value).trim();
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        if (code < 0x20 || code === 0x7f)
            return '';
    }
    return text;
}

function themeLine(theme, themeDark) {
    const light = oneLine(theme);
    const dark = oneLine(themeDark);
    if (light !== '' && dark !== '')
        return `theme = light:${light},dark:${dark}`;
    const name = light !== '' ? light : dark;
    return name === '' ? null : `theme = ${name}`;
}

function clampInt(value, max) {
    const n = Math.round(Number(value));
    if (!Number.isFinite(n) || n < 0)
        return null;
    return Math.min(max, n);
}

// Ghostty binds 74 keys out of the box and the tab overview is not one of
// them, so a drop-down with tabs has no way to show them: the overview lives
// behind an action Ghostty publishes to nobody and a title bar this window
// does not have. The keybind goes in the extension's own config file, which
// only the quick terminal reads, so it never reaches the Ghostty windows
// that do have a title bar to click.
//
// Anything that is not a plain combination is dropped rather than written.
// Ghostty parses its config line by line and a line it cannot read is a
// warning in a log nobody is watching, so the check happens here.
const KEYBIND = /^[a-z0-9_+]+$/;

function overviewLine(shortcut) {
    const combo = String(shortcut).trim().toLowerCase();
    if (combo === '' || !KEYBIND.test(combo))
        return null;
    return `keybind = ${combo}=toggle_tab_overview`;
}

export function appearanceConfig({
    tabBar = 'config', tabBarAlways = false, opacity = null, theme = '',
    themeDark = '', fontSize = 0, padding = -1, cursorStyle = 'config',
    cursorBlink = 'config', confirmClose = 'config', windowTheme = 'config',
    tabOverview = '', tabBarButtons = false, cssPath = '',
} = {}) {
    const lines = [
        '# Written by the Ghostty quick terminal extension on every change.',
        '# Edits here are lost: these are the appearance settings in its',
        '# preferences, and your own quick-terminal.conf overrides them.',
    ];
    // Hidden is about whether the bar shows at all, which is a different
    // Ghostty setting from where it sits, and `config` writes neither so
    // the Ghostty config keeps both.
    if (tabBar === 'hidden') {
        lines.push('window-show-tab-bar = never');
    } else if (tabBar === 'top' || tabBar === 'bottom') {
        lines.push(`gtk-tabs-location = ${tabBar}`);
        lines.push(`window-show-tab-bar = ${tabBarAlways ? 'always' : 'auto'}`);
    } else if (tabBarAlways) {
        // Asking for the bar with a single tab says something even when
        // where it sits is left to Ghostty. Not asking writes nothing, so
        // `auto` is never pinned over a config that chose otherwise.
        lines.push('window-show-tab-bar = always');
    }
    // The new tab button, the View Open Tabs button and the main menu all
    // live inside the tab bar, in a box GTK only shows when the title bar
    // style is `tabs`. A drop-down has no title bar, so without this there
    // is no button for any of them anywhere, and the menu that carries the
    // four splits has nowhere to be. Hence a tab bar that is drawn as the
    // title bar: it is the only place those buttons can exist here.
    if (tabBarButtons && tabBar !== 'hidden')
        lines.push('gtk-titlebar-style = tabs');
    // A leading `?` so a reload after the runtime directory has been swept
    // is a line Ghostty skips rather than an error it reports. The path is
    // built from `WAYLAND_DISPLAY`, which is an environment variable and so
    // not ours to vouch for either.
    const css = oneLine(cssPath);
    if (css !== '')
        lines.push(`gtk-custom-css = ?${css}`);
    if (opacity !== null)
        lines.push(`background-opacity = ${clampOpacity(opacity)}`);
    const themed = themeLine(theme, themeDark);
    if (themed !== null)
        lines.push(themed);
    if (windowTheme !== 'config' && WINDOW_THEMES.includes(windowTheme))
        lines.push(`window-theme = ${windowTheme}`);
    // Zero font size and negative padding are not sizes anyone wants, which
    // is what makes them usable as "the config decides".
    const size = clampInt(fontSize, MAX_FONT_SIZE);
    if (size !== null && size > 0)
        lines.push(`font-size = ${size}`);
    const pad = clampInt(padding, MAX_PADDING);
    if (pad !== null) {
        lines.push(`window-padding-x = ${pad}`);
        lines.push(`window-padding-y = ${pad}`);
    }
    if (cursorStyle !== 'config' && CURSOR_STYLES.includes(cursorStyle))
        lines.push(`cursor-style = ${cursorStyle}`);
    if (TRISTATE.includes(cursorBlink) && cursorBlink !== 'config')
        lines.push(`cursor-style-blink = ${cursorBlink === 'on'}`);
    if (TRISTATE.includes(confirmClose) && confirmClose !== 'config')
        lines.push(`confirm-close-surface = ${confirmClose === 'on'}`);
    const overview = overviewLine(tabOverview);
    if (overview !== null)
        lines.push(overview);
    return `${lines.join('\n')}\n`;
}
