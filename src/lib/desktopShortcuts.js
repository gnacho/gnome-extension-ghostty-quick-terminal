// Reads the shortcuts this desktop already answers to. Preferences run out
// of process and cannot ask Mutter, so the GSettings schemas are the only
// source available; Gio and Gtk are all this needs, which also makes it
// runnable outside the shell.

import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk?version=4.0';

import {humanizeKey, isScannableKey, KEYBINDING_SCHEMAS} from './shortcutConflicts.js';

const MEDIA_KEYS_SCHEMA = 'org.gnome.settings-daemon.plugins.media-keys';
const CUSTOM_KEYBINDING_SCHEMA = `${MEDIA_KEYS_SCHEMA}.custom-keybinding`;

// Accelerators are compared the way GTK reads them, so `<Primary>a` matches
// `<Control>a` and `<Super><Alt>Up` matches `<Alt><Super>Up`.
export function normalizeAccelerator(accelerator) {
    if (!accelerator)
        return '';
    const [ok, keyval, mask] = Gtk.accelerator_parse(accelerator);
    if (!ok || keyval === 0)
        return '';
    return Gtk.accelerator_name(keyval, mask);
}

function schemaOwners(source, id) {
    const schema = source.lookup(id, true);
    if (!schema)
        return [];
    const settings = new Gio.Settings({settings_schema: schema});
    const owners = [];
    for (const key of schema.list_keys()) {
        if (!isScannableKey(key))
            continue;
        const value = settings.get_value(key);
        // These schemas also hold settings that are not shortcuts, such as
        // timeouts and volume steps, so only lists of strings are read.
        if (value.get_type_string() !== 'as')
            continue;
        owners.push({label: humanizeKey(key), accelerators: value.deepUnpack()});
    }
    return owners;
}

function customOwners(source, _) {
    const schema = source.lookup(MEDIA_KEYS_SCHEMA, true);
    if (!schema)
        return [];
    const plugin = new Gio.Settings({settings_schema: schema});
    const owners = [];
    for (const path of plugin.get_strv('custom-keybindings')) {
        const custom = new Gio.Settings({schema_id: CUSTOM_KEYBINDING_SCHEMA, path});
        const name = custom.get_string('name');
        owners.push({
            label: name === '' ? _('A custom shortcut') : `“${name}”`,
            accelerators: [custom.get_string('binding')],
        });
    }
    return owners;
}

// Every desktop action bound to a combination right now: the GNOME schemas
// first, then the custom shortcuts added in the settings panel. A schema
// that this GNOME does not ship is skipped rather than throwing.
export function desktopShortcutOwners(_ = text => text) {
    const source = Gio.SettingsSchemaSource.get_default();
    if (!source)
        return [];
    const owners = [];
    for (const id of KEYBINDING_SCHEMAS)
        owners.push(...schemaOwners(source, id));
    owners.push(...customOwners(source, _));
    return owners;
}
