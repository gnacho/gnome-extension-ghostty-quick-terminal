import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import Meta from 'gi://Meta';
import Shell from 'gi://Shell';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension, gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';

import {appearanceConfig, chromeCss} from './lib/appearance.js';
import {DBusApi} from './lib/dbus.js';
import {SIZE_STEP} from './lib/geometry.js';
import {ConfigWatcher, GhosttyClient, OVERRIDES_FILE, binaryStamp, launchArgs, loadQuickTerminalConfig, windowUi} from './lib/ghostty.js';
import {extendTabMenu, resourceOverlay} from './lib/tabMenu.js';
import {DEFAULT_CONFIG, applyOverrides} from './lib/ghosttyConfig.js';
import {PanelIcon} from './lib/panelIcon.js';
import {PrefsWindow} from './lib/prefsWindow.js';
import {runsItsOwnCommand, shellWrapper} from './lib/shellWrapper.js';
import {activateWindowAction} from './lib/windowActions.js';
import {QuickTerminal} from './lib/terminal.js';

// The shell disables extensions when the screen locks. The Ghostty process,
// its pre-lock visibility, and its window id (a plain number, not a window
// reference) are parked here across that so running jobs survive a lock
// without a hidden terminal reappearing or another window being adopted.
let parked = null;

// Settings written into the appearance file, each of which has to reach a
// terminal that is already open.
const APPEARANCE_KEYS = [
    'tab-bar', 'tab-bar-always', 'override-opacity', 'opacity', 'theme',
    'theme-dark', 'window-theme', 'font-size', 'padding', 'cursor-style',
    'cursor-blink', 'confirm-close', 'tab-overview-shortcut',
    'tab-bar-buttons', 'tab-bar-window-controls', 'tab-bar-menu',
    'keybinds',
];

// Settings that describe the window the shell draws rather than the terminal
// Ghostty draws, so they never reach the config file: they override what was
// read from Ghostty's own.
const OVERRIDE_KEYS = ['position', 'autohide', 'animation'];

// A slider dragged in the preferences writes its key on every step it
// passes, and a write used to be a file rewritten and a SIGUSR2 for Ghostty
// to re-read every config file it was given. Changes are gathered for long
// enough to let a gesture finish, which is short enough that nobody waits
// for it.
const APPEARANCE_COALESCE_MS = 120;

export default class GhosttyQuickTerminalExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._cancellable = new Gio.Cancellable();
        // The interface file and the binary it was read from.
        this._windowUi = null;
        this._windowUiStamp = null;
        // Set before the terminal exists: adopting a parked one makes it
        // visible straight away, and the callback fires from in there.
        this._focusShortcuts = false;
        this._terminal = new QuickTerminal({
            settings: this._settings,
            launch: () => this._launch(),
            onVisibility: () => {
                this._prefsWindow?.sync();
            },
            onFocus: focused => this._syncFocusShortcuts(focused),
            isCompanion: window => this._prefsWindow?.matches(window) ?? false,
        });
        this._prefsWindow = new PrefsWindow({title: this.metadata.name, terminal: this._terminal});
        if (parked?.client.alive)
            this._terminal.adopt(parked.client, {visible: parked.visible, windowId: parked.windowId});
        parked = null;

        Main.wm.addKeybinding('toggle', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT,
            Shell.ActionMode.NORMAL | Shell.ActionMode.OVERVIEW,
            () => this._terminal.toggle());
        this._ghosttyConfig = DEFAULT_CONFIG;
        this._applyConfig();
        this._syncFocusShortcuts(this._terminal.focused);
        Main.wm.addKeybinding('toggle-maximize', this._settings,
            Meta.KeyBindingFlags.IGNORE_AUTOREPEAT, Shell.ActionMode.NORMAL,
            () => this._terminal.toggleMaximize());
        this._maximizeChangedId = this._settings.connect('changed::maximize',
            () => this._terminal.replace());
        this._sizeChangedId = this._settings.connect('changed::size',
            () => this._terminal.replace());
        this._monitorChangedId = this._settings.connect('changed::monitor',
            () => this._terminal.replace());
        this._spanChangedId = this._settings.connect('changed::span',
            () => this._terminal.replace());
        this._alignmentChangedId = this._settings.connect('changed::alignment',
            () => this._terminal.replace());
        this._appearanceChangedIds = APPEARANCE_KEYS.map(key =>
            this._settings.connect(`changed::${key}`, () => this._queueAppearance()));
        this._overrideChangedIds = OVERRIDE_KEYS.map(key =>
            this._settings.connect(`changed::${key}`, () => this._applyConfig()));
        this._appearancePending = 0;
        this._appearanceStamp = null;
        this._chromeText = '';
        this._reloadToken = null;
        // The first write is not deferred: the file has to be there before
        // anything launches a terminal that is told to read it.
        this._writeAppearance();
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
        const windowId = this._terminal.windowId;
        this._cancellable.cancel();
        this._cancellable = null;
        this._reloadToken = null;
        if (this._appearancePending)
            GLib.Source.remove(this._appearancePending);
        this._appearancePending = 0;
        this._watcher.destroy();
        this._watcher = null;
        this._dbus.destroy();
        this._dbus = null;
        Main.wm.removeKeybinding('toggle');
        this._syncFocusShortcuts(false);
        Main.wm.removeKeybinding('toggle-maximize');
        this._settings.disconnect(this._maximizeChangedId);
        this._settings.disconnect(this._sizeChangedId);
        this._settings.disconnect(this._spanChangedId);
        this._settings.disconnect(this._alignmentChangedId);
        this._settings.disconnect(this._monitorChangedId);
        this._settings.disconnect(this._panelIconChangedId);
        for (const id of [...this._appearanceChangedIds, ...this._overrideChangedIds])
            this._settings.disconnect(id);
        this._appearanceChangedIds = null;
        this._overrideChangedIds = null;
        this._panelIcon?.destroy();
        this._panelIcon = null;
        this._windowUi = null;
        this._windowUiStamp = null;
        this._prefsWindow.destroy();
        this._prefsWindow = null;
        const client = this._terminal.destroy({keepHidden: locked && !restoreVisible});
        this._terminal = null;
        if (locked && client)
            parked = {client, visible: restoreVisible, windowId};
        else
            client?.terminate();
        this._settings = null;
    }

    // The tab menu setting is read at launch, and the script that keeps its
    // variable to Ghostty has to be named in the config by then.
    _launch() {
        this._writeAppearance();
        return new GhosttyClient(launchArgs(
            this._settings.get_string('ghostty-command'),
            this.dir.get_child(OVERRIDES_FILE).get_path(),
            this._settings.get_strv('extra-args'),
            this._appearancePath()), this._tabMenuEnv());
    }

    // The appearance lives in a file of its own so that a change reaches a
    // terminal that is already running: Ghostty re-reads its config files on
    // SIGUSR2, while the command line stays as it was started with. The
    // runtime directory is the right home for it, since it is rewritten on
    // every enable and means nothing once the session is over.
    // The display is in the name because a nested shell, which is how this
    // is tested, shares the runtime directory with the session around it and
    // would otherwise write over the appearance its terminal is reading.
    _appearancePath() {
        // Wayland allows an absolute path there, which would turn the name
        // into a path of its own.
        const display = (GLib.getenv('WAYLAND_DISPLAY') ?? 'display').replaceAll('/', '-');
        return GLib.build_filenamev([
            GLib.get_user_runtime_dir(),
            'ghostty-quick-terminal',
            `appearance-${display}.conf`,
        ]);
    }

    _chromePath() {
        return this._appearancePath().replace(/\.conf$/, '.css');
    }

    _tabMenuPath() {
        return this._appearancePath().replace(/\.conf$/, '-window.ui');
    }

    // The environment the terminal is launched with, which is where the tab
    // menu has to be settled: a resource overlay is read once, when the
    // process starts, so unlike the appearance this cannot reach a terminal
    // that is already open. The preferences say as much.
    //
    // Anything that does not work out means launching with nothing added:
    // the terminal is the point, and a menu item is not worth a window that
    // fails to build.
    _tabMenuEnv() {
        if (!this._settings.get_boolean('tab-menu'))
            return {};
        try {
            // Read once per binary. An update can replace it between one
            // launch and the next, and the new one has to be given its own
            // file rather than the one the old one was built from.
            const command = this._settings.get_string('ghostty-command');
            const stamp = binaryStamp(command);
            if (this._windowUiStamp !== stamp) {
                this._windowUi = windowUi(command);
                this._windowUiStamp = stamp;
            }
            if (!this._windowUi)
                return {};
            // The uuid goes in because one item is a command that opens these
            // very preferences, which is the only way a menu Ghostty draws
            // can reach the shell at all.
            const text = extendTabMenu(this._windowUi.text, _, this.uuid);
            if (text === null)
                return {};
            const path = this._tabMenuPath();
            const file = Gio.File.new_for_path(path);
            this._makeRuntimeDir(file);
            file.replace_contents(new TextEncoder().encode(text), null, false,
                Gio.FileCreateFlags.REPLACE_DESTINATION, null);
            const overlay = resourceOverlay(this._windowUi.resource, path);
            return overlay ? {G_RESOURCE_OVERLAYS: overlay} : {};
        } catch (e) {
            console.warn(`${this.uuid}: could not extend the tab menu: ${e.message}`);
            return {};
        }
    }

    // The runtime directory is swept between sessions, so every write into
    // it has to be ready to make it again.
    _makeRuntimeDir(file) {
        try {
            file.get_parent().make_directory_with_parents(null);
        } catch (e) {
            if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.EXISTS))
                throw e;
        }
    }

    // The shell Ghostty runs, behind a script that keeps the variable of the
    // tab menu from reaching it. Empty leaves the command to Ghostty, which
    // is also what happens until its config has been read. A new tab needs the
    // file, so it is only named once it is there.
    _shellPath() {
        if (!this._settings.get_boolean('tab-menu') ||
            runsItsOwnCommand(this._settings.get_strv('extra-args')))
            return '';
        const wrapper = shellWrapper(this._ghosttyConfig?.shell);
        if (!wrapper)
            return '';
        const path = GLib.build_filenamev([
            this._appearancePath().replace(/\.conf$/, '-shell'), wrapper.name,
        ]);
        const file = Gio.File.new_for_path(path);
        try {
            // Left alone once it is right, since a tab may be opening on it.
            if (!this._canExecute(file) || !this._holds(file, wrapper.script)) {
                this._makeRuntimeDir(file);
                file.replace_contents(new TextEncoder().encode(wrapper.script), null, false,
                    Gio.FileCreateFlags.REPLACE_DESTINATION, null);
                file.set_attribute_uint32('unix::mode', 0o700,
                    Gio.FileQueryInfoFlags.NONE, null);
            }
            // Some systems mount the runtime directory without permission to
            // run anything in it, where naming the script would mean a
            // terminal with no shell.
            return this._canExecute(file) ? path : '';
        } catch (e) {
            console.warn(`${this.uuid}: could not write the shell script: ${e.message}`);
            return '';
        }
    }

    _holds(file, text) {
        try {
            return new TextDecoder().decode(file.load_contents(null)[1]) === text;
        } catch {
            return false;
        }
    }

    _canExecute(file) {
        try {
            return file.query_info('access::can-execute', Gio.FileQueryInfoFlags.NONE, null)
                .get_attribute_boolean('access::can-execute');
        } catch {
            return false;
        }
    }

    // The CSS is a file of its own because `gtk-custom-css` takes a path,
    // not a block. Nothing to hide means no file at all and no line in the
    // appearance config, so a Ghostty that was never asked to load CSS
    // never loads any.
    _writeChrome() {
        const text = chromeCss({
            windowControls: this._settings.get_boolean('tab-bar-window-controls'),
            mainMenu: this._settings.get_boolean('tab-bar-menu'),
        });
        this._chromeText = text;
        const file = Gio.File.new_for_path(this._chromePath());
        if (text === '') {
            try {
                file.delete(null);
            } catch (e) {
                if (!e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND))
                    throw e;
            }
            return '';
        }
        file.replace_contents(new TextEncoder().encode(text), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        return file.get_path();
    }

    // One write for however many keys changed, which with a slider is one
    // per step it passed through.
    _queueAppearance() {
        if (this._appearancePending)
            return;
        this._appearancePending = GLib.timeout_add(GLib.PRIORITY_DEFAULT,
            APPEARANCE_COALESCE_MS, () => {
                this._appearancePending = 0;
                this._writeAppearance();
                return GLib.SOURCE_REMOVE;
            });
    }

    _writeAppearance() {
        const path = this._appearancePath();
        const file = Gio.File.new_for_path(path);
        this._makeRuntimeDir(file);
        // The buttons only exist while the bar stands in for the title bar,
        // so with that off there is nothing for the CSS to reach.
        const tabBarButtons = this._settings.get_boolean('tab-bar-buttons');
        this._chromeText = '';
        const cssPath = tabBarButtons ? this._writeChrome() : '';
        const text = appearanceConfig({
            cssPath,
            shellPath: this._shellPath(),
            keybinds: this._settings.get_value('keybinds').deepUnpack(),
            ghosttyKeybinds: this._ghosttyConfig?.keybinds ?? [],
            tabBar: this._settings.get_string('tab-bar'),
            tabBarAlways: this._settings.get_boolean('tab-bar-always'),
            opacity: this._settings.get_boolean('override-opacity')
                ? this._settings.get_double('opacity')
                : null,
            theme: this._settings.get_string('theme'),
            themeDark: this._settings.get_string('theme-dark'),
            tabOverview: this._settings.get_string('tab-overview-shortcut'),
            tabBarButtons,
            windowTheme: this._settings.get_string('window-theme'),
            fontSize: this._settings.get_int('font-size'),
            padding: this._settings.get_int('padding'),
            cursorStyle: this._settings.get_string('cursor-style'),
            cursorBlink: this._settings.get_string('cursor-blink'),
            confirmClose: this._settings.get_string('confirm-close'),
        });
        file.replace_contents(new TextEncoder().encode(text), null, false,
            Gio.FileCreateFlags.REPLACE_DESTINATION, null);
        // The file is written whatever happens, so a runtime directory that
        // was swept gets it back. The signal is not: SIGUSR2 has Ghostty
        // re-read every config file it was given, which is work for nothing
        // when the terminal would end up looking exactly as it does.
        const stamp = `${this._chromeText}\u0000${text}`;
        if (stamp === this._appearanceStamp)
            return;
        this._appearanceStamp = stamp;
        this._terminal?.reloadConfig();
    }

    // The resize shortcuts ship bound to Ctrl and the arrow keys, which is
    // where a hand already is, and the shell can only take a combination
    // from every application at once. So they exist while the terminal has
    // the keyboard and not a moment longer: with another window focused, on
    // screen or not, Ctrl and the arrows belong to that window.
    _syncFocusShortcuts(focused) {
        if (focused === this._focusShortcuts)
            return;
        this._focusShortcuts = focused;
        if (!focused) {
            Main.wm.removeKeybinding('size-inc');
            Main.wm.removeKeybinding('size-dec');
            return;
        }
        // Autorepeat is wanted here: holding the key resizes continuously.
        Main.wm.addKeybinding('size-inc', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this._terminal.adjustSize(SIZE_STEP));
        Main.wm.addKeybinding('size-dec', this._settings,
            Meta.KeyBindingFlags.NONE, Shell.ActionMode.NORMAL,
            () => this._terminal.adjustSize(-SIZE_STEP));
    }

    _syncPanelIcon() {
        const wanted = this._settings.get_boolean('panel-icon');
        if (wanted && !this._panelIcon) {
            this._panelIcon = new PanelIcon({
                onToggle: () => this._terminal.toggle(),
                hasWindow: () => this._terminal.hasWindow,
                onPreferences: () => this.openPreferences(),
                isVisible: () => this._terminal.visible,
                onShow: state => state ? this._terminal.show() : this._terminal.hide(),
                // The dialog opens inside the terminal, so the terminal has
                // to be on screen for anyone to see it.
                onAbout: () => {
                    if (!this._terminal.visible)
                        this._terminal.show();
                    activateWindowAction(this._terminal.window, 'about');
                },
            });
            Main.panel.addToStatusArea(this.uuid, this._panelIcon);
        } else if (!wanted && this._panelIcon) {
            this._panelIcon.destroy();
            this._panelIcon = null;
        }
    }

    // The config Ghostty reported is kept as it came, so a preference turned
    // back to "from the Ghostty config" goes back to what Ghostty said
    // without having to ask it again.
    _applyConfig() {
        this._terminal?.setConfig(applyOverrides(this._ghosttyConfig ?? DEFAULT_CONFIG, {
            position: this._settings.get_string('position'),
            autohide: this._settings.get_string('autohide'),
            animationMs: this._settings.get_int('animation'),
        }));
    }

    // Reads can overlap, since the file watcher and the D-Bus method both
    // ask for one and neither waits for the other. Two processes started in
    // order are not two processes that finish in order, so the newest read
    // is the one that gets to speak and an older one that comes back late is
    // dropped rather than allowed to reinstate the config it found.
    async _reloadConfig() {
        const token = {};
        this._reloadToken = token;
        const command = this._settings.get_string('ghostty-command');
        try {
            const config = await loadQuickTerminalConfig(command, this._cancellable);
            if (this._reloadToken !== token)
                return;
            this._ghosttyConfig = config;
            this._applyConfig();
            // The shell and the keybinds in there go by this config.
            this._writeAppearance();
        } catch (e) {
            const cancelled = e instanceof GLib.Error &&
                e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED);
            if (!cancelled)
                console.warn(`${this.uuid}: could not read Ghostty config: ${e.message}`);
        }
    }
}
