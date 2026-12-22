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
function themeLine(theme, themeDark) {
    const light = theme.trim();
    const dark = themeDark.trim();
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
    tabOverview = '',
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
    }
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
