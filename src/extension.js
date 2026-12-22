import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

import {DBusApi} from './lib/dbus.js';
import {SIZE_STEP} from './lib/geometry.js';
import {ConfigWatcher, GhosttyClient, OVERRIDES_FILE, launchArgs, loadQuickTerminalConfig} from './lib/ghostty.js';
import {PanelIcon} from './lib/panelIcon.js';
import {QuickTerminal} from './lib/terminal.js';

// The shell disables extensions when the screen locks. The Ghostty process
// and its pre-lock visibility are parked here across that so running jobs
// survive a lock without a hidden terminal reappearing on unlock.
let parked = null;

export default class GhosttyQuickTerminalExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._cancellable = new Gio.Cancellable();
        this._terminal = new QuickTerminal({
            settings: this._settings,
            launch: () => new GhosttyClient(launchArgs(
                this._settings.get_string('ghostty-command'),
                this.dir.get_child(OVERRIDES_FILE).get_path(),
                this._settings.get_strv('extra-args'),
                this._appearance())),
        });
        if (parked?.client.alive)
            this._terminal.adopt(parked.client, {visible: parked.visible});
        parked = null;

        Main.wm.addKeybinding('toggle', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._terminal.toggle());
        // Autorepeat is wanted here: holding the key resizes continuously.
        Main.wm.addKeybinding('size-inc', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this._terminal.adjustSize(SIZE_STEP));
        Main.wm.addKeybinding('size-dec', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this._terminal.adjustSize(-SIZE_STEP));
        this._sizeChangedId = this._settings.connect('changed::size',
            () => this._terminal.replace());
        this._monitorChangedId = this._settings.connect('changed::monitor',
            () => this._terminal.replace());
        this._spanChangedId = this._settings.connect('changed::span',
            () => this._terminal.replace());
        this._alignmentChangedId = this._settings.connect('changed::alignment',
            () => this._terminal.replace());
        this._panelIcon = null;
        this._panelIconChangedId = this._settings.connect('changed::panel-icon',
            () => this._syncPanelIcon());
        this._syncPanelIcon();
        this._dbus = new DBusApi(this._terminal, () => this._reloadConfig());
        this._watcher = new ConfigWatcher(() => this._reloadConfig());
        this._reloadConfig();
    }

    disable() {
        const locked = Main.sessionMode.isLocked;
        const restoreVisible = locked && this._terminal.visible && !this._terminal.autohide;
        this._cancellable.cancel();
        this._cancellable = null;
        this._watcher.destroy();
        this._watcher = null;
        this._dbus.destroy();
        this._dbus = null;
        Main.wm.removeKeybinding('toggle');
        Main.wm.removeKeybinding('size-inc');
        Main.wm.removeKeybinding('size-dec');
        this._settings.disconnect(this._sizeChangedId);
        this._settings.disconnect(this._spanChangedId);
        this._settings.disconnect(this._alignmentChangedId);
        this._settings.disconnect(this._monitorChangedId);
        this._settings.disconnect(this._panelIconChangedId);
        this._panelIcon?.destroy();
        this._panelIcon = null;
        const client = this._terminal.destroy({keepHidden: locked && !restoreVisible});
        this._terminal = null;
        if (locked && client)
            parked = {client, visible: restoreVisible};
        else
            client?.terminate();
        this._settings = null;
    }

    // Read at launch, since Ghostty takes these on its command line. A
    // change applies to the next terminal the extension starts.
    _appearance() {
        return {
            tabBar: this._settings.get_string('tab-bar'),
            opacity: this._settings.get_boolean('override-opacity')
                ? this._settings.get_double('opacity')
                : null,
            theme: this._settings.get_string('theme'),
        };
    }

    _syncPanelIcon() {
        const wanted = this._settings.get_boolean('panel-icon');
        if (wanted && !this._panelIcon) {
            this._panelIcon = new PanelIcon(() => this._terminal.toggle());
            Main.panel.addToStatusArea(this.uuid, this._panelIcon);
        } else if (!wanted && this._panelIcon) {
            this._panelIcon.destroy();
            this._panelIcon = null;
        }
    }

    async _reloadConfig() {
        const command = this._settings.get_string('ghostty-command');
        try {
            const config = await loadQuickTerminalConfig(command, this._cancellable);
            this._terminal?.setConfig(config);
        } catch (e) {
            const cancelled = e instanceof GLib.Error &&
                e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
            if (!cancelled)
                console.warn(`${this.uuid}: could not read Ghostty config: ${e.message}`);
        }
    }
}
