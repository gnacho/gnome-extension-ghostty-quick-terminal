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
    const sentence = translate(
        '%s already uses this combination. Setting it here takes it over, and that action stops working.');
    return sentence.replace('%s', conflict.label);
}
