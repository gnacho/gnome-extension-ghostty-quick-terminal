// Spots a shortcut the desktop already answers to, so setting one here does
// not quietly take over a GNOME action. No GNOME imports, unit tested.

// Schemas GNOME keeps its own shortcuts in. Read in this order, which is
// also the order a combination reaches them in.
export const KEYBINDING_SCHEMAS = Object.freeze([
    'org.gnome.desktop.wm.keybindings',
    'org.gnome.shell.keybindings',
    'org.gnome.mutter.keybindings',
    'org.gnome.mutter.wayland.keybindings',
    'org.gnome.settings-daemon.plugins.media-keys',
]);

// Keys the desktop sets but does not act on: the `-static` entries in
// media-keys are the vendor defaults behind the editable ones, and listing
// them again only doubles the noise.
export function isScannableKey(key) {
    return !key.endsWith('-static');
}

// `switch-to-workspace-up` reads as `Switch to workspace up`, which is what
// the settings panel shows for the same action.
export function humanizeKey(key) {
    const words = String(key).replace(/[-_]+/g, ' ').trim();
    if (words === '')
        return '';
    return words[0].toUpperCase() + words.slice(1);
}

// `entries` are `{label, accelerators}` pairs gathered from the desktop and
// from the extension itself. `normalize` turns an accelerator into a
// comparable form; without it the comparison is textual, which misses
// `<Primary>a` against `<Control>a`.
export function findConflict(accelerator, entries, normalize = value => value) {
    const target = normalize(accelerator);
    if (!target)
        return null;
    for (const {label, accelerators} of entries) {
        for (const candidate of accelerators ?? []) {
            if (candidate && normalize(candidate) === target)
                return {label, accelerator: candidate};
        }
    }
    return null;
}

// The sentence shown once a combination turns out to be taken. Kept here so
// the wording is tested rather than assembled inline. The translation comes
// in as a function because this module has no GNOME imports, which is what
// lets it be unit tested; untranslated it is the English above.
export function conflictMessage(conflict, translate = text => text) {
    if (!conflict)
        return '';
    // The shell hears a combination before any window does, so one it holds
    // cannot be taken over from inside the terminal.
    const sentence = conflict.unreachable ? translate(
        '%s already uses this combination and gets it first, so it would not reach the terminal.') : translate(
        '%s already uses this combination. Setting it here takes it over, and that action stops working.');
    return sentence.replace('%s', conflict.label);
}

// Escape and Backspace do two jobs in the capture dialog, which is why they
// are read here rather than compared inline: pressed on their own they close
// it and empty the setting, and pressed with a modifier they are shortcuts
// like any other. Taking them whatever the modifiers put Ctrl+Escape out of
// reach, which is a combination GNOME leaves free and `Gtk.accelerator_valid`
// accepts, and it is the one a user asked for.
export const KEY_ESCAPE = 0xff1b;
export const KEY_BACKSPACE = 0xff08;

// Whether the combination is one GTK will take is decided by the caller and
// passed in, since asking GTK is what this module may not do.
export function shortcutKeyAction(keyval, mask, accepted) {
    if (mask === 0 && keyval === KEY_ESCAPE)
        return 'cancel';
    if (mask === 0 && keyval === KEY_BACKSPACE)
        return 'clear';
    if (!accepted)
        return 'ignore';
    return 'set';
}
