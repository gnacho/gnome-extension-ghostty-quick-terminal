import Adw from 'gi://Adw';
import Gdk from 'gi://Gdk';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

const GHOSTTY_REFERENCE = 'https://ghostty.org/docs/config/reference#quick-terminal-position';

export default class GhosttyQuickTerminalPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const page = new Adw.PreferencesPage();
        page.add(this._shortcutGroup(window, settings));
        page.add(this._terminalGroup(settings));
        page.add(this._appearanceGroup(settings));
        page.add(this._ghosttyGroup(window));
        window.add(page);
    }

    _shortcutGroup(window, settings) {
        const group = new Adw.PreferencesGroup({
            title: 'Shortcuts',
            description: 'A shortcut set here is taken by the shell, so pick ' +
                'combinations no application needs and that GNOME does not ' +
                'already use. The resize shortcuts only act while the ' +
                'terminal is focused.',
        });
        group.add(this._shortcutRow(window, settings, 'toggle',
            'Toggle the terminal', 'Shows, focuses or hides the quick terminal'));
        group.add(this._shortcutRow(window, settings, 'size-inc',
            'Grow the terminal', 'Adds 5 percent along the drop axis'));
        group.add(this._shortcutRow(window, settings, 'size-dec',
            'Shrink the terminal', 'Removes 5 percent along the drop axis'));
        return group;
    }

    _shortcutRow(window, settings, key, title, subtitle) {
        const row = new Adw.ActionRow({title, subtitle, activatable: true});
        const label = new Gtk.ShortcutLabel({disabled_text: 'Not set', valign: Gtk.Align.CENTER});
        const sync = () => label.set_accelerator(settings.get_strv(key)[0] ?? '');
        sync();
        settings.connect(`changed::${key}`, sync);
        row.add_suffix(label);
        row.connect('activated', () => this._captureShortcut(window, settings, key));
        return row;
    }

    _terminalGroup(settings) {
        const group = new Adw.PreferencesGroup({title: 'Terminal'});
        group.add(this._monitorRow(settings));

        const size = Adw.SpinRow.new_with_range(10, 100, 5);
        size.title = 'Size';
        size.subtitle = 'Percent of the work area along the drop axis';
        settings.bind('size', size, 'value', Gio.SettingsBindFlags.DEFAULT);
        group.add(size);

        const panelIcon = new Adw.SwitchRow({
            title: 'Panel icon',
            subtitle: 'Adds a terminal button to the top bar',
        });
        settings.bind('panel-icon', panelIcon, 'active', Gio.SettingsBindFlags.DEFAULT);
        group.add(panelIcon);

        const command = new Adw.EntryRow({title: 'Ghostty command'});
        settings.bind('ghostty-command', command, 'text', Gio.SettingsBindFlags.DEFAULT);
        group.add(command);

        const args = new Adw.EntryRow({title: 'Extra arguments', show_apply_button: true});
        args.text = settings.get_strv('extra-args').join(' ');
        args.connect('apply', () => {
            try {
                const [, argv] = GLib.shell_parse_argv(args.text);
                settings.set_strv('extra-args', argv);
            } catch {
                settings.set_strv('extra-args', []);
            }
        });
        group.add(args);
        return group;
    }

    // These reach Ghostty on its command line, so they take effect the next
    // time the extension starts a terminal, not on the running one.
    _appearanceGroup(settings) {
        const group = new Adw.PreferencesGroup({
            title: 'Appearance',
            description: 'Applies to the quick terminal only, and from the ' +
                'next time it starts. Your Ghostty config keeps everything ' +
                'left untouched here.',
        });

        const values = ['hidden', 'bottom'];
        const tabBar = new Adw.ComboRow({
            title: 'Tab bar',
            subtitle: 'Ghostty draws top tabs in the title bar, which a drop-down has not',
            model: Gtk.StringList.new(['Hidden', 'At the bottom']),
            selected: Math.max(0, values.indexOf(settings.get_string('tab-bar'))),
        });
        tabBar.connect('notify::selected',
            () => settings.set_string('tab-bar', values[tabBar.selected]));
        group.add(tabBar);

        const opacity = new Adw.SpinRow({
            title: 'Background opacity',
            adjustment: new Gtk.Adjustment({lower: 0.1, upper: 1, step_increment: 0.05}),
            digits: 2,
        });
        const override = new Adw.SwitchRow({
            title: 'Override the background opacity',
            subtitle: 'Off keeps background-opacity from the Ghostty config',
        });
        settings.bind('override-opacity', override, 'active', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('opacity', opacity, 'value', Gio.SettingsBindFlags.DEFAULT);
        settings.bind('override-opacity', opacity, 'sensitive', Gio.SettingsBindFlags.GET);
        group.add(override);
        group.add(opacity);

        const theme = new Adw.EntryRow({
            title: 'Theme',
            tooltip_text: 'A name from `ghostty +list-themes`, capitals ' +
                'included. Ghostty ignores a name it does not know.',
        });
        settings.bind('theme', theme, 'text', Gio.SettingsBindFlags.DEFAULT);
        group.add(theme);
        return group;
    }

    // Connected outputs are offered by connector name. A name saved for an
    // output that is gone stays in the list, marked, so unplugging a monitor
    // does not silently rewrite the setting.
    _monitorRow(settings) {
        const values = ['config', 'focused', 'primary', 'pointer'];
        const labels = ['From the Ghostty config', 'Focused window', 'Primary monitor', 'Monitor under the pointer'];
        const monitors = Gdk.Display.get_default().get_monitors();
        for (let i = 0; i < monitors.get_n_items(); i++) {
            const monitor = monitors.get_item(i);
            if (!monitor.connector)
                continue;
            values.push(monitor.connector);
            labels.push(monitor.description
                ? `${monitor.connector} (${monitor.description})`
                : monitor.connector);
        }
        const current = settings.get_string('monitor');
        if (!values.includes(current)) {
            values.push(current);
            labels.push(`${current} (not connected)`);
        }
        const row = new Adw.ComboRow({
            title: 'Monitor',
            subtitle: 'Screen the terminal drops on',
            model: Gtk.StringList.new(labels),
            selected: values.indexOf(current),
        });
        row.connect('notify::selected',
            () => settings.set_string('monitor', values[row.selected]));
        return row;
    }

    _ghosttyGroup(window) {
        const group = new Adw.PreferencesGroup({
            title: 'From the Ghostty config',
            description: 'Position, autohide, animation duration and screen come from ' +
                'the quick-terminal keys in your Ghostty config and apply when the ' +
                'file is saved.',
        });
        const row = new Adw.ActionRow({
            title: 'Ghostty configuration reference',
            subtitle: 'quick-terminal-position and related keys',
            activatable: true,
        });
        row.add_suffix(new Gtk.Image({icon_name: 'adw-external-link-symbolic', valign: Gtk.Align.CENTER}));
        row.connect('activated', () => {
            new Gtk.UriLauncher({uri: GHOSTTY_REFERENCE}).launch(window, null, null);
        });
        group.add(row);
        return group;
    }

    _captureShortcut(parent, settings, key) {
        const dialog = new Adw.Dialog({title: 'Set shortcut', content_width: 360});
        const box = new Gtk.Box({
            orientation: Gtk.Orientation.VERTICAL,
            spacing: 12,
            margin_top: 24,
            margin_bottom: 24,
            margin_start: 24,
            margin_end: 24,
        });
        box.append(new Gtk.Label({label: 'Press a key combination.'}));
        box.append(new Gtk.Label({label: 'Backspace clears it. Escape cancels.', css_classes: ['dim-label']}));
        dialog.set_child(box);

        const controller = new Gtk.EventControllerKey();
        controller.connect('key-pressed', (ctrl, keyval, keycode, state) => {
            const mask = state & Gtk.accelerator_get_default_mod_mask();
            if (keyval === Gdk.KEY_Escape) {
                dialog.close();
                return Gdk.EVENT_STOP;
            }
            if (keyval === Gdk.KEY_BackSpace) {
                settings.set_strv(key, []);
                dialog.close();
                return Gdk.EVENT_STOP;
            }
            if (!Gtk.accelerator_valid(keyval, mask))
                return Gdk.EVENT_PROPAGATE;
            settings.set_strv(key, [Gtk.accelerator_name_with_keycode(null, keyval, keycode, mask)]);
            dialog.close();
            return Gdk.EVENT_STOP;
        });
        dialog.add_controller(controller);
        dialog.present(parent);
    }
}
