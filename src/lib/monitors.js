// Picks the monitor the quick terminal drops on. No GNOME imports, unit
// tested.

// Preferences that do not name a monitor. Anything else is a connector name
// such as DP-1, honoured only while that output is connected.
export const FROM_CONFIG = 'config';
export const FOCUSED = 'focused';
export const PRIMARY = 'primary';
export const POINTER = 'pointer';

export const MONITOR_PREFERENCES = [FROM_CONFIG, FOCUSED, PRIMARY, POINTER];

// How an output is named in the preferences. The display name is what
// Mutter publishes for it, the same string the Displays panel shows, and two
// identical monitors share it, so the connector always comes along.
export function monitorLabel(displayName, connector) {
    return displayName ? `${displayName} (${connector})` : connector;
}

function inRange(index, count) {
    return Number.isInteger(index) && index >= 0 && index < count;
}

// `preference` is the extension setting, `context` the shell state: `screen`
// from the Ghostty config, the primary, pointer and focused monitor indices,
// and the connector name of each monitor. A preference that cannot be
// honoured right now falls back to the Ghostty config, so unplugging the
// monitor named in the settings leaves a working terminal.
export function resolveMonitor(preference, context) {
    const {screen, primary, pointer, focused, connectors} = context;
    const count = connectors.length;
    if (count === 0)
        return 0;

    const fromConfig = screen === 'pointer' ? pointer : primary;
    let index;
    switch (preference) {
    case FOCUSED:
        index = focused;
        break;
    case PRIMARY:
        index = primary;
        break;
    case POINTER:
        index = pointer;
        break;
    case FROM_CONFIG:
        index = fromConfig;
        break;
    default:
        index = connectors.indexOf(preference);
        break;
    }
    if (inRange(index, count))
        return index;
    return inRange(fromConfig, count) ? fromConfig : 0;
}
