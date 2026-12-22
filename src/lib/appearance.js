// Ghostty command line flags for the look of the drop-down window. No GNOME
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

// Flags are how these keys reach Ghostty: the pinned config file is passed
// with --config-file and would override anything set here, while the user's
// own config loads before the command line and does not.
// An `opacity` of null and an empty `theme` keep whatever the user
// configured.
export function appearanceArgs({tabBar = 'hidden', opacity = null, theme = ''} = {}) {
    const args = [];
    if (tabBar === 'bottom')
        args.push('--gtk-tabs-location=bottom', '--window-show-tab-bar=always');
    if (opacity !== null)
        args.push(`--background-opacity=${clampOpacity(opacity)}`);
    const name = theme.trim();
    if (name !== '')
        args.push(`--theme=${name}`);
    return args;
}
