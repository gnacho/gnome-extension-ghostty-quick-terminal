// Ghostty configuration for the look of the drop-down window. No GNOME
// imports, unit tested.

// Ghostty draws top tabs inside the title bar, which a drop-down does not
// have, so the bar is either hidden or at the bottom of the window.
export const TAB_BARS = ['hidden', 'bottom'];

const MIN_OPACITY = 0.1;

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
export function appearanceConfig({tabBar = 'hidden', opacity = null, theme = ''} = {}) {
    const lines = [
        '# Written by the Ghostty quick terminal extension on every change.',
        '# Edits here are lost: these are the appearance settings in its',
        '# preferences, and your own quick-terminal.conf overrides them.',
    ];
    // Ghostty draws top tabs in the title bar a drop-down has not, so the
    // only placement worth offering is the bottom. Saying it either way
    // keeps a reload from leaving the previous value in place.
    lines.push(`gtk-tabs-location = ${tabBar === 'bottom' ? 'bottom' : 'top'}`);
    lines.push(`window-show-tab-bar = ${tabBar === 'bottom' ? 'always' : 'auto'}`);
    if (opacity !== null)
        lines.push(`background-opacity = ${clampOpacity(opacity)}`);
    const name = theme.trim();
    if (name !== '')
        lines.push(`theme = ${name}`);
    return `${lines.join('\n')}\n`;
}
