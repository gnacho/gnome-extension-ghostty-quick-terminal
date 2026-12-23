import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences, gettext as _} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import {ALIGNMENTS, POSITIONS} from './lib/geometry.js';
import {desktopShortcutOwners, normalizeAccelerator} from './lib/desktopShortcuts.js';
import {CURSOR_STYLES, TAB_BARS, TRISTATE, WINDOW_THEMES} from './lib/appearance.js';
import {formatArgs, parseArgs} from './lib/extraArgs.js';
import {
    KEYBIND_GROUPS, RESERVED_TRIGGERS, effectiveKeybinds, keyFromTrigger, parseKeybinds, triggerFromKey,
} from './lib/keybinds.js';
import {monitorLabel} from './lib/monitors.js';
import {inhibitSystemShortcuts} from './lib/systemShortcuts.js';
import {parseThemes, themeSections, themeValues} from './lib/themes.js';
import {conflictMessage, findConflict, humanizeKey, shortcutKeyAction} from './lib/shortcutConflicts.js';

const GHOSTTY_REFERENCE = 'https://ghostty.org/docs/config/reference#quick-terminal-position';

// The resize pair has no row, but a combination it holds is still taken.
const SHORTCUT_KEYS = ['toggle', 'size-inc', 'size-dec', 'toggle-maximize'];

function shortcutTitle(key) {
    return {
        'toggle': _('Toggle the terminal'),
        'size-inc': _('Grow the terminal'),
        'size-dec': _('Shrink the terminal'),
        'toggle-maximize': _('Maximize the terminal'),
    }[key];
}

const MODIFIERS = [
    ['ctrl', Gdk.ModifierType.CONTROL_MASK],
    ['alt', Gdk.ModifierType.ALT_MASK],
    ['shift', Gdk.ModifierType.SHIFT_MASK],
    ['super', Gdk.ModifierType.SUPER_MASK],
];

// Ghostty's spelling of a combination in GTK's, empty when it has none.
function triggerAccelerator(trigger) {
    const parsed = keyFromTrigger(trigger);
    if (!parsed)
        return '';
    const keyval = parsed.name
        ? Gdk.keyval_from_name(parsed.name)
        : Gdk.unicode_to_keyval(parsed.character.codePointAt(0));
    const mask = MODIFIERS.filter(([name]) => parsed.mods.includes(name))
        .reduce((bits, [, bit]) => bits | bit, 0);
    return Gtk.accelerator_name(keyval, mask);
}

function acceleratorLabel(accelerator) {
    const [, keyval, mask] = Gtk.accelerator_parse(accelerator);
    return Gtk.accelerator_get_label(keyval, mask);
}

const POSITIONS_WITH_CONFIG = ['config', ...POSITIONS];

export default class GhosttyQuickTerminalPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        window.add(this._page('terminal', _('Terminal'), 'utilities-terminal-symbolic', [
            this._placementGroup(settings),
            this._behaviourGroup(settings),
            this._ghosttyGroup(window, settings),
        ]));
        window.add(this._page('tabs', _('Tabs'), 'tab-new-symbolic', [
            this._tabBarGroup(settings),
            this._tabMenuGroup(settings),
        ]));
        window.add(this._page('appearance', _('Appearance'), 'applications-graphics-symbolic', [
            this._coloursGroup(settings),
            this._textGroup(settings),
        ]));
        window.add(this._page('shortcuts', _('Shortcuts'), 'input-keyboard-symbolic', [
            this._shortcutGroup(window, settings),
            ...this._keybindGroups(window, settings),
        ]));
    }

    _page(name, title, iconName, groups) {
        const page = new Adw.PreferencesPage({name, title, icon_name: iconName});
        for (const group of groups)
            page.add(group);
        return page;
    }

    _shortcutGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Anywhere'),
            description: _('A shortcut set here is taken by the shell, so pick combinations no application needs and that GNOME does not already use.'),
        });
        for (const [key, subtitle] of [
            ['toggle', _('Shows, focuses or hides the quick terminal')],
            ['toggle-maximize', _('Fills the work area and puts it back, size and span kept')],
        ])
            group.add(this._shortcutRow(window, settings, key, shortcutTitle(key), subtitle));
        return group;
    }

    _shortcutRow(window, settings, key, title, subtitle) {
        const row = new Adw.ActionRow({title, subtitle, activatable: true});
        const warning = new Gtk.Image({
            icon_name: 'dialog-warning-symbolic',
            valign: Gtk.Align.CENTER,
            visible: false,
        });
        const label = new Gtk.ShortcutLabel({disabled_text: _('Not set'), valign: Gtk.Align.CENTER});
        // A combination can also become taken while the window is open, by
        // another row here or in the settings panel, so the warning is
        // recomputed on every change rather than only when it is set.
        const sync = () => {
            const accelerator = settings.get_strv(key)[0] ?? '';
            label.set_accelerator(accelerator);
            const conflict = this._findConflict(accelerator, settings, key);
            warning.visible = conflict !== null;
            warning.tooltip_text = conflictMessage(conflict, _);
        };
        sync();
        for (const other of SHORTCUT_KEYS)
            settings.connect(`changed::${other}`, sync);
        row.add_suffix(warning);
        row.add_suffix(label);
        row.connect('activated', () => this._capture(window, {
            read: (keyval, keycode, mask) => Gtk.accelerator_valid(keyval, mask)
                ? Gtk.accelerator_name_with_keycode(null, keyval, keycode, mask)
                : null,
            conflict: accelerator => this._findConflict(accelerator, settings, key),
            set: accelerator => settings.set_strv(key, accelerator ? [accelerator] : []),
        }));
        return row;
    }

    // The extension's own shortcuts come first, so taking one of them
    // is reported as such instead of pointing at a GNOME action.
    _shortcutOwners(settings, exceptKey) {
        const ours = SHORTCUT_KEYS
            .filter(key => key !== exceptKey)
            .map(key => ({
                label: `“${shortcutTitle(key)}”`,
                accelerators: settings.get_strv(key),
            }));
        return [...ours, ...desktopShortcutOwners(_)];
    }

    _findConflict(accelerator, settings, key) {
        if (!accelerator)
            return null;
        return findConflict(accelerator, this._shortcutOwners(settings, key), normalizeAccelerator);
    }

    // Every Ghostty setting the preferences mirror has "from the Ghostty
    // config" as its first choice, so they all build the same way.
    _comboRow(settings, key, title, subtitle, values, labels) {
        const row = new Adw.ComboRow({
            title,
            subtitle,
            model: Gtk.StringList.new(labels),
            selected: Math.max(0, values.indexOf(settings.get_string(key))),
        });
        row.connect('notify::selected', () => settings.set_string(key, values[row.selected]));
        return row;
    }

    _placementGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('Position and size')});
        group.add(this._comboRow(settings, 'position', _('Position'),
            _('Edge the terminal drops from'),
            POSITIONS_WITH_CONFIG,
            [_('From the Ghostty config'), _('Top'), _('Bottom'), _('Left'), _('Right'), _('Center')]));
        group.add(this._monitorRow(settings));

        const size = Adw.SpinRow.new_with_range(10, 100, 5);
        size.title = _('Size');
        size.subtitle = _('Percent of the work area along the drop axis');
        settings.bind('size', size, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(size);

        const span = Adw.SpinRow.new_with_range(10, 100, 5);
        span.title = _('Span');
        span.subtitle = _('Percent of the work area across the drop axis, ignored when centered');
        settings.bind('span', span, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(span);

        const alignmentRow = new Adw.ComboRow({
            title: _('Alignment'),
            subtitle: _('Where a terminal narrower than the work area sits along its edge'),
            model: Gtk.StringList.new([_('Start'), _('Center'), _('End')]),
            selected: Math.max(0, ALIGNMENTS.indexOf(settings.get_string('alignment'))),
        });
        alignmentRow.connect('notify::selected',
            () => settings.set_string('alignment', ALIGNMENTS[alignmentRow.selected]));
        const syncGeometry = () => {
            // Maximized, the three of them describe a terminal that is not
            // on screen, and across the whole edge there is nothing left to
            // align either.
            const maximized = settings.get_boolean('maximize');
            size.sensitive = !maximized;
            span.sensitive = !maximized;
            alignmentRow.sensitive = !maximized && settings.get_int('span') < 100;
        };
        syncGeometry();
        settings.connect('changed::span', syncGeometry);
        settings.connect('changed::maximize', syncGeometry);
        group.add(alignmentRow);

        // A state rather than a preference, but it outlives the session and
        // its shortcut comes unbound, so leaving it out would mean a feature
        // the preferences cannot reach at all.
        const maximize = new Adw.SwitchRow({
            title: _('Maximize'),
            subtitle: _('Fills the work area; size and span keep their values'),
        });
        settings.bind('maximize', maximize, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(maximize);
        return group;
    }

    _behaviourGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('Behaviour')});
        group.add(this._comboRow(settings, 'autohide', _('Hide when it loses focus'),
            _('Puts the terminal away as soon as another window takes the keyboard'),
            TRISTATE, [_('From the Ghostty config'), _('On'), _('Off')]));

        group.add(this._comboRow(settings, 'confirm-close', _('Confirm before closing'),
            _('Asks before closing a tab or split with something still running in it'),
            TRISTATE, [_('From the Ghostty config'), _('On'), _('Off')]));
        const animation = Adw.SpinRow.new_with_range(-1, 2000, 10);
        animation.title = _('Animation duration');
        animation.subtitle = _('Milliseconds to slide in and out; 0 is instant, -1 the Ghostty config');
        settings.bind('animation', animation, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(animation);

        const panelIcon = new Adw.SwitchRow({
            title: _('Panel icon'),
            subtitle: _('Adds a terminal button to the top bar'),
        });
        settings.bind('panel-icon', panelIcon, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(panelIcon);
        return group;
    }

    // From here to the text group, the settings reach Ghostty in a config
    // file the extension writes, so a change applies to the terminal that is
    // already open.
    _tabBarGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('Tab bar')});

        const tabBar = new Adw.ComboRow({
            title: _('Tab bar'),
            subtitle: _('Left and right are missing because Ghostty has no such thing'),
            model: Gtk.StringList.new([
                _('From the Ghostty config'), _('Hidden'), _('At the top'), _('At the bottom'),
            ]),
            selected: Math.max(0, TAB_BARS.indexOf(settings.get_string('tab-bar'))),
        });
        tabBar.connect('notify::selected',
            () => settings.set_string('tab-bar', TAB_BARS[tabBar.selected]));
        group.add(tabBar);

        const always = new Adw.SwitchRow({
            title: _('Tab bar with a single tab'),
            subtitle: _('Off brings it in as soon as there are two'),
        });
        settings.bind('tab-bar-always', always, 'active', Gio.SettingsBindFlags.DEFAULT);
        const buttons = new Adw.SwitchRow({
            title: _('Buttons in the tab bar'),
            subtitle: _('A new tab button, the open tabs button and the menu holding the splits'),
            tooltip_text: _('GTK keeps those buttons in the title bar, and a drop-down has none, so the tab bar is drawn as the title bar to hold them. Off leaves no button for any of them anywhere. The window controls come along, since they share that box.'),
        });
        settings.bind('tab-bar-buttons', buttons, 'active', Gio.SettingsBindFlags.DEFAULT);
        // Hidden is the one choice both rows have nothing to say about: a
        // bar that is not drawn has neither a single tab nor buttons.
        const controls = new Adw.SwitchRow({
            title: _('Window controls in the tab bar'),
            subtitle: _('Minimise and close, which come with the bar standing in for the title bar'),
            tooltip_text: _('Off hides them: a drop-down cannot be minimised in any useful way and the key that opened it closes it again, so they take room in a bar whose point is the tabs.'),
        });
        settings.bind('tab-bar-window-controls', controls, 'active',
            Gio.SettingsBindFlags.DEFAULT);
        const menu = new Adw.SwitchRow({
            title: _('Main menu button in the tab bar'),
            subtitle: _('Off leaves the new tab button and the open tabs button on their own'),
            tooltip_text: _('Everything in that menu is also in the one a right click on the terminal itself opens, splits and the Ghostty config included, and the new tab button keeps its own dropdown for the splits either way.'),
        });
        settings.bind('tab-bar-menu', menu, 'active', Gio.SettingsBindFlags.DEFAULT);
        const syncBar = () => {
            const shown = settings.get_string('tab-bar') !== 'hidden';
            always.sensitive = shown;
            buttons.sensitive = shown;
            // Neither button exists at all unless the bar is drawn as the
            // title bar, so neither row has anything to say until then.
            const chrome = shown && settings.get_boolean('tab-bar-buttons');
            controls.sensitive = chrome;
            menu.sensitive = chrome;
        };
        syncBar();
        settings.connect('changed::tab-bar', syncBar);
        settings.connect('changed::tab-bar-buttons', syncBar);
        group.add(always);
        group.add(buttons);
        group.add(controls);
        group.add(menu);
        return group;
    }

    _tabMenuGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('Tab menu')});
        // Not tied to the rows above: the menu a tab opens is there whether
        // or not the bar carries buttons, and the bar is where a drop-down
        // with its tabs at the bottom invites the pointer.
        const tabMenu = new Adw.SwitchRow({
            title: _('Window actions on the tab menu'),
            subtitle: _('Takes effect the next time the terminal starts'),
            tooltip_text: _('A secondary click on a tab offers one item, Change Tab Title. This adds a new tab, closing the tab, copy, paste, the command palette and these preferences to it. Ghostty draws that menu itself, so the extension replaces the interface file the window is built from, which needs GLib’s gresource tool: without it the menu stays as Ghostty ships it.'),
        });
        settings.bind('tab-menu', tabMenu, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(tabMenu);
        return group;
    }

    _coloursGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Colours'),
            description: _('Applies to the quick terminal only, and to the one already open. Your Ghostty config keeps everything left untouched here.'),
        });
        const themes = this._themeList(settings);
        group.add(this._themeRow(settings, 'theme', _('Theme'),
            _('Every theme Ghostty ships, searchable. The ones it signs itself come first, then a few widely used ones, and the rest stays alphabetical.'),
            themes));
        group.add(this._themeRow(settings, 'theme-dark', _('Dark theme'),
            _('Filled in alongside the theme above, the terminal follows the system light and dark preference. Left empty, the theme above is used for both.'),
            themes));
        group.add(this._comboRow(settings, 'window-theme', _('Window theme'),
            _('Which theme the window itself follows'), WINDOW_THEMES,
            [_('From the Ghostty config'), _('From the background colour'), _('From the system'),
                _('Light'), _('Dark'), _('Ghostty colours')]));

        const override = new Adw.SwitchRow({
            title: _('Override the background opacity'),
            subtitle: _('Off keeps background-opacity from the Ghostty config'),
        });
        settings.bind('override-opacity', override, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(override);

        const scale = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0.1, 1, 0.05);
        scale.hexpand = true;
        scale.draw_value = true;
        scale.value_pos = Gtk.PositionType.LEFT;
        scale.digits = 2;
        scale.width_request = 220;
        for (const mark of [0.25, 0.5, 0.75])
            scale.add_mark(mark, Gtk.PositionType.BOTTOM, null);
        const opacity = new Adw.ActionRow({title: _('Background opacity')});
        opacity.add_suffix(scale);
        settings.bind('opacity', scale.adjustment, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('override-opacity', opacity, 'sensitive', Gio.SettingsBindFlags.GET);
        group.add(opacity);
        return group;
    }

    _textGroup(settings) {
        const group = new Adw.PreferencesGroup({title: _('Text and cursor')});
        const fontSize = Adw.SpinRow.new_with_range(0, 72, 1);
        fontSize.title = _('Font size');
        fontSize.subtitle = _('Points; 0 takes the size from the Ghostty config');
        settings.bind('font-size', fontSize, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(fontSize);

        const padding = Adw.SpinRow.new_with_range(-1, 200, 1);
        padding.title = _('Window padding');
        padding.subtitle = _('Pixels between the text and the edge; -1 takes it from the Ghostty config');
        settings.bind('padding', padding, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(padding);

        group.add(this._comboRow(settings, 'cursor-style', _('Cursor'),
            _('Shape of the cursor'), CURSOR_STYLES,
            [_('From the Ghostty config'), _('Block'), _('Bar'), _('Underline'), _('Hollow block')]));
        group.add(this._comboRow(settings, 'cursor-blink', _('Cursor blink'),
            _('The Ghostty config also leaves it to whatever is running in the terminal'),
            TRISTATE, [_('From the Ghostty config'), _('On'), _('Off')]));
        return group;
    }

    // What Ghostty answers to inside the terminal. The rows start from what
    // it says it has, the user's config included, and only what is changed
    // here is stored.
    _keybindGroups(window, settings) {
        const binds = parseKeybinds(this._askGhostty(settings, '+list-keybinds', '--plain'));
        const rows = [];
        const sync = () => {
            const active = this._activeKeybinds(settings, binds);
            const shell = this._shortcutOwners(settings, null);
            for (const row of rows)
                row.sync(active, shell);
        };
        const groups = KEYBIND_GROUPS.map(({key, title, actions}) => {
            const group = new Adw.PreferencesGroup({title: _(title)});
            if (key === 'tabs')
                group.description = _('From here on it is Ghostty that answers, and only inside the quick terminal. The combinations shown are the ones in your Ghostty config until you change them.');

            for (const {action, title: name} of actions)
                rows.push(this._keybindRow(window, settings, binds, this._keybindStore(settings, action), _(name)));
            if (key === 'tabs')
                rows.push(this._keybindRow(window, settings, binds, this._overviewStore(settings), _('Tab overview')));
            for (const {row} of rows.filter(entry => !entry.row.parent))
                group.add(row);
            return group;
        });
        sync();
        for (const key of ['keybinds', 'tab-overview-shortcut', ...SHORTCUT_KEYS])
            settings.connect(`changed::${key}`, sync);
        return groups;
    }

    _activeKeybinds(settings, binds) {
        return effectiveKeybinds(settings.get_value('keybinds').deepUnpack(), binds,
            settings.get_string('tab-overview-shortcut'));
    }

    _keybindStore(settings, action) {
        const read = () => settings.get_value('keybinds').deepUnpack();
        const write = custom => settings.set_value('keybinds', new GLib.Variant('a{ss}', custom));
        return {
            action,
            changed: () => action in read(),
            set: trigger => write({...read(), [action]: trigger}),
            reset: () => {
                const custom = read();
                delete custom[action];
                write(custom);
            },
        };
    }

    // The overview has a setting of its own because Ghostty binds nothing
    // to it, so its default is one the extension brings.
    _overviewStore(settings) {
        const key = 'tab-overview-shortcut';
        return {
            action: 'toggle_tab_overview',
            changed: () => settings.get_string(key) !== settings.get_default_value(key).unpack(),
            set: trigger => settings.set_string(key, trigger),
            reset: () => settings.reset(key),
        };
    }

    _keybindRow(window, settings, binds, store, title) {
        const row = new Adw.ActionRow({title, activatable: true});
        const warning = new Gtk.Image({
            icon_name: 'dialog-warning-symbolic',
            valign: Gtk.Align.CENTER,
            visible: false,
        });
        const label = new Gtk.ShortcutLabel({disabled_text: _('Not set'), valign: Gtk.Align.CENTER});
        const reset = new Gtk.Button({
            icon_name: 'edit-undo-symbolic',
            tooltip_text: _('Put back what it had'),
            valign: Gtk.Align.CENTER,
            css_classes: ['flat'],
        });
        reset.connect('clicked', () => store.reset());
        for (const suffix of [warning, label, reset])
            row.add_suffix(suffix);
        row.connect('activated', () => this._capture(window, {
            read: (keyval, keycode, mask, group) => this._triggerFromEvent(keyval, keycode, mask, group),
            conflict: trigger => this._keybindConflict(trigger, store.action,
                this._activeKeybinds(settings, binds), this._shortcutOwners(settings, null)),
            set: trigger => store.set(trigger),
        }));
        const sync = (active, shell) => {
            const triggers = active.filter(({action}) => action === store.action).map(({trigger}) => trigger);
            const [first = '', ...others] = triggers.map(triggerAccelerator).filter(Boolean);
            label.accelerator = first;
            row.subtitle = others.length === 0 ? '' : GLib.markup_escape_text(
                // Translators: %s is a list of key combinations.
                _('Also %s').replace('%s', others.map(acceleratorLabel).join(', ')), -1);
            reset.visible = store.changed();
            const conflict = triggers.length === 0
                ? null
                : this._keybindConflict(triggers[0], store.action, active, shell);
            warning.visible = conflict !== null;
            warning.tooltip_text = conflictMessage(conflict, _);
        };
        return {row, sync};
    }

    // The shell is asked first: what it holds never reaches Ghostty, while
    // another action inside the terminal can be made to give way.
    _keybindConflict(trigger, action, active, shell) {
        const accelerator = triggerAccelerator(trigger);
        const taken = findConflict(accelerator, shell, normalizeAccelerator);
        if (taken)
            return {...taken, unreachable: true};
        const names = new Map(KEYBIND_GROUPS.flatMap(group => group.actions)
            .map(entry => [entry.action, _(entry.title)]));
        names.set('toggle_tab_overview', _('Tab overview'));
        return findConflict(accelerator, active
            .filter(bind => bind.action !== action)
            .map(bind => ({
                label: `“${names.get(bind.action) ?? humanizeKey(bind.action)}”`,
                accelerators: [triggerAccelerator(bind.trigger)],
            })), normalizeAccelerator);
    }

    // Ghostty goes by what a key types without modifiers, so Shift and 2 is
    // shift+2 whatever the layout puts up there. The keypad is the exception:
    // without Num Lock its keys are other keys.
    _triggerFromEvent(keyval, keycode, mask, group) {
        let key = keyval;
        if (!Gdk.keyval_name(keyval)?.startsWith('KP_')) {
            const [ok, plain] = Gdk.Display.get_default().translate_key(keycode, 0, group);
            if (ok)
                key = plain;
        }
        const code = Gdk.keyval_to_unicode(key);
        const trigger = triggerFromKey({
            name: Gdk.keyval_name(key) ?? '',
            character: code > 0x20 ? String.fromCodePoint(code) : '',
            mods: MODIFIERS.filter(([, bit]) => mask & bit).map(([name]) => name),
        });
        return trigger && !RESERVED_TRIGGERS.includes(trigger) ? trigger : null;
    }

    _askGhostty(settings, ...args) {
        try {
            const proc = Gio.Subprocess.new(
                [settings.get_string('ghostty-command'), ...args],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            const [, stdout] = proc.communicate_utf8(null, null);
            return proc.get_successful() ? stdout : '';
        } catch (error) {
            console.debug(`ghostty-quick-terminal: no answer to ${args[0]}: ${error.message}`);
            return '';
        }
    }

    // Ghostty knows its own themes, so it is asked rather than guessed.
    // Measured at 35 to 54 milliseconds for 819 of them, paid once while
    // the dialog is being built. Asked it cannot be, the row falls back to
    // a text field: an empty picker would offer nothing at all.
    _themeList(settings) {
        return parseThemes(this._askGhostty(settings, '+list-themes', '--plain'));
    }

    // A searchable picker rather than a name to type, because Ghostty
    // ignores a theme it does not know without saying so, and a typo in a
    // text field looked exactly like a setting that did nothing.
    _themeRow(settings, key, title, tooltip, names) {
        if (names.length === 0) {
            const entry = new Adw.EntryRow({title, tooltip_text: tooltip});
            settings.bind(key, entry, 'text', Gio.SettingsBindFlags.DEFAULT);
            return entry;
        }

        const headings = {
            config: '',
            builtin: _('From Ghostty'),
            popular: _('Widely used'),
            all: _('Everything else'),
            missing: _('Not installed'),
        };
        const sections = themeSections(names, settings.get_string(key));
        const values = themeValues(sections);
        const models = Gio.ListStore.new(Gtk.StringList.$gtype);
        const headers = new Map();
        let first = 0;
        for (const section of sections) {
            headers.set(first, headings[section.key]);
            first += section.items.length;
            models.append(Gtk.StringList.new(section.items.map(
                name => name === '' ? _('From the Ghostty config') : name)));
        }

        const row = new Adw.ComboRow({
            title,
            tooltip_text: tooltip,
            model: Gtk.FlattenListModel.new(models),
            expression: new Gtk.PropertyExpression(Gtk.StringObject, null, 'string'),
            enable_search: true,
        });

        // The groups come from the sections of the model, which the search
        // filter carries through, so a filtered list stays labelled.
        const factory = new Gtk.SignalListItemFactory();
        factory.connect('setup', (_factory, header) => {
            header.child = new Gtk.Label({
                xalign: 0,
                css_classes: ['heading'],
                margin_start: 12,
                margin_top: 6,
                margin_bottom: 6,
            });
        });
        factory.connect('bind', (_factory, header) => {
            const heading = headers.get(header.start) ?? '';
            header.child.label = heading;
            header.child.visible = heading !== '';
        });
        row.header_factory = factory;

        const show = () => {
            const at = values.indexOf(settings.get_string(key));
            row.selected = at >= 0 ? at : 0;
        };
        show();
        row.connect('notify::selected', () => {
            const value = values[row.selected] ?? '';
            if (value !== settings.get_string(key))
                settings.set_string(key, value);
        });
        // The row and the settings both belong to the window being filled,
        // so the handler goes when they do.
        settings.connect(`changed::${key}`, show);
        return row;
    }

    // Connected outputs are offered by connector name. A name saved for an
    // output that is gone stays in the list, marked, so unplugging a monitor
    // does not silently rewrite the setting.
    // Mutter publishes the name the Displays panel shows, which the
    // preferences cannot ask the shell for from out here. GDK knows the
    // outputs too but calls them by their marketing description, so it is
    // the fallback rather than the source.
    _outputs() {
        try {
            const reply = Gio.DBus.session.call_sync(
                'org.gnome.Mutter.DisplayConfig', '/org/gnome/Mutter/DisplayConfig',
                'org.gnome.Mutter.DisplayConfig', 'GetCurrentState', null, null,
                Gio.DBusCallFlags.NONE, 2000, null);
            const monitors = reply.get_child_value(1);
            const outputs = [];
            for (let i = 0; i < monitors.n_children(); i++) {
                const monitor = monitors.get_child_value(i);
                const [connector] = monitor.get_child_value(0).deep_unpack();
                const name = monitor.get_child_value(2)
                    .lookup_value('display-name', GLib.VariantType.new('s'));
                outputs.push({connector, displayName: name?.unpack() ?? null});
            }
            if (outputs.length > 0)
                return outputs;
        } catch {
            // Mutter not answering is not a reason to fail the dialog.
        }
        const monitors = Gdk.Display.get_default().get_monitors();
        const outputs = [];
        for (let i = 0; i < monitors.get_n_items(); i++) {
            const monitor = monitors.get_item(i);
            if (monitor.connector)
                outputs.push({connector: monitor.connector, displayName: monitor.description});
        }
        return outputs;
    }

    _monitorRow(settings) {
        const values = ['config', 'focused', 'primary', 'pointer'];
        const labels = [_('From the Ghostty config'), _('Focused window'), _('Primary monitor'), _('Monitor under the pointer')];
        for (const {connector, displayName} of this._outputs()) {
            values.push(connector);
            labels.push(monitorLabel(displayName, connector));
        }
        const current = settings.get_string('monitor');
        if (!values.includes(current)) {
            values.push(current);
            // Translators: %s is a monitor name.
            labels.push(_('%s (not connected)').replace('%s', current));
        }
        const row = new Adw.ComboRow({
            title: _('Monitor'),
            subtitle: _('Screen the terminal drops on'),
            model: Gtk.StringList.new(labels),
            selected: values.indexOf(current),
        });
        row.connect('notify::selected',
            () => settings.set_string('monitor', values[row.selected]));
        return row;
    }

    _ghosttyGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: _('Ghostty'),
            description: _('Position, monitor, autohide and animation start from the quick-terminal keys in your Ghostty config. Anything set here wins over the file.'),
        });
        const args = new Adw.EntryRow({title: _('Extra arguments'), show_apply_button: true});
        args.text = formatArgs(settings.get_strv('extra-args'));
        args.connect('changed', () => args.remove_css_class('error'));
        args.connect('apply', () => {
            const argv = parseArgs(args.text);
            if (argv) {
                settings.set_strv('extra-args', argv);
                return;
            }
            // What was stored stays: one quote too few is no reason to
            // lose the rest.
            args.add_css_class('error');
            window.add_toast(new Adw.Toast({
                title: _('Not saved: a quote is left open in the extra arguments'),
            }));
        });
        group.add(args);

        const row = new Adw.ActionRow({
            title: _('Ghostty configuration reference'),
            subtitle: _('quick-terminal-position and related keys'),
            activatable: true,
        });
        row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic', valign: Gtk.Align.CENTER}));
        row.connect('activated', () => {
            new Gtk.UriLauncher({uri: GHOSTTY_REFERENCE}).launch(window, null, null);
        });
        group.add(row);
        return group;
    }

    // `read` turns a key press into a combination, or null for one that
    // cannot be used; `set` stores it, empty for none.
    _capture(parent, {read, conflict: findTaken, set}) {
        const dialog = new Adw.Dialog({title: _('Set shortcut'), content_width: 360});
        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 12,
            margin_top: 24,
            margin_bottom: 24,
            margin_start: 24,
            margin_end: 24,
        });
        const prompt = new Gtk.Label({
            label: _('Press a key combination.'),
            wrap: true,
            justify: Gtk.Justification.CENTER,
        });
        box.append(prompt);
        box.append(new Gtk.Label({label: _('Backspace on its own clears it. Escape on its own cancels. With a modifier they are shortcuts like any other.'), css_classes: ['dim-label'], wrap: true, justify: Gtk.Justification.CENTER}));
        dialog.set_child(box);

        const controller = new Gtk.EventControllerKey();
        controller.connect('key-pressed', (ctrl, keyval, keycode, state) => {
            const mask = state & Gtk.accelerator_get_default_mod_mask();
            const value = read(keyval, keycode, mask, ctrl.get_group());
            const action = shortcutKeyAction(keyval, mask, value !== null);
            if (action === 'cancel') {
                dialog.close();
                return Gdk.EVENT_STOP;
            }
            if (action === 'clear') {
                set('');
                dialog.close();
                return Gdk.EVENT_STOP;
            }
            if (action === 'ignore') {
                if (!ctrl.get_current_event()?.is_modifier())
                    prompt.label = _('That combination cannot be used here. Press another one.');
                return Gdk.EVENT_PROPAGATE;
            }
            dialog.close();
            const conflict = findTaken(value);
            if (conflict)
                this._confirmConflict(parent, conflict, () => set(value));
            else
                set(value);
            return Gdk.EVENT_STOP;
        });
        dialog.add_controller(controller);
        dialog.present(parent);

        // The dialog is on screen by now, so it has a surface to ask with.
        // Without this the combinations GNOME, another extension or this one
        // already hold never arrive here, and setting one of them looks like
        // a dialog that ignores the keyboard.
        const restoreShortcuts = inhibitSystemShortcuts(dialog);
        if (restoreShortcuts)
            dialog.connect('closed', () => restoreShortcuts());
    }

    // Taking a combination the desktop already answers to is allowed, since
    // only the person at the keyboard knows which action they would rather
    // keep, but it is never done without saying so.
    _confirmConflict(parent, conflict, accept) {
        const dialog = new Adw.AlertDialog({
            heading: _('Combination already in use'),
            body: conflictMessage(conflict, _),
        });
        dialog.add_response('cancel', _('Cancel'));
        dialog.add_response('replace', _('Set anyway'));
        dialog.set_response_appearance('replace', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.set_default_response('cancel');
        dialog.set_close_response('cancel');
        dialog.connect('response', (_dialog, response) => {
            if (response === 'replace')
                accept();
        });
        dialog.present(parent);
    }
}
