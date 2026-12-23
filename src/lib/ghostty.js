// Everything that talks to Ghostty: launching it, reading its config, and
// watching the config directory.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';


import {parseShowConfig, quickTerminalSettings} from './ghosttyConfig.js';

// Patching the prototype belongs where it happens once, not inside a
// function that is called on every config reload.
Gio._promisify(Gio.Subprocess.prototype, 'communicate_utf8_async');

// Application id of the quick terminal. Distinct from Ghostty's default so
// the window never joins the user's regular Ghostty instance.
export const APP_ID = 'is.abn.GhosttyQuickTerminal';

const DEBOUNCE_MS = 500;

// Ghostty applies config-file imports after command line flags, so the
// keys a drop-down must not lose live in a file passed as one.
export const OVERRIDES_FILE = 'quick-terminal.conf';

// Config files are read in the order they are given, so the pinned file
// comes last and the appearance written by the extension before it. The `?`
// marks the appearance file as optional: it lives in the runtime directory
// and the terminal has to start even if it is not there.
export function launchArgs(command, overridesPath, extraArgs = [], appearancePath = null) {
    return [
        command,
        `--class=${APP_ID}`,
        '--gtk-single-instance=false',
        ...appearancePath ? [`--config-file=?${appearancePath}`] : [],
        `--config-file=${overridesPath}`,
        ...extraArgs,
    ];
}

// A Ghostty process the shell launched. Mutter reports a Wayland client's pid
// from its socket credentials, so the window belongs to the process spawned
// here, not to a guess about its title or class.
export class GhosttyClient {
    constructor(argv, env = {}) {
        const launcher = new Gio.SubprocessLauncher({flags: Gio.SubprocessFlags.NONE});
        for (const [key, value] of Object.entries(env))
            launcher.setenv(key, value, true);
        this._subprocess = launcher.spawnv(argv);
        this._pid = Number(this._subprocess.get_identifier());
        this._exited = false;
        this.onExit = null;
        this._subprocess.wait_async(null, () => {
            this._exited = true;
            this.onExit?.();
        });
    }

    get alive() {
        return !this._exited;
    }

    ownsWindow(window) {
        return this._pid > 0 && window.get_pid() === this._pid;
    }

    // Ghostty installs a SIGUSR2 handler that reloads its configuration,
    // which is how a change to the appearance file reaches a terminal that
    // is already running. 12 is SIGUSR2 on the platforms the shell runs on.
    reloadConfig() {
        if (this.alive)
            this._subprocess.send_signal(12);
    }

    terminate() {
        if (this.alive)
            this._subprocess.send_signal(15);
    }
}

export async function loadQuickTerminalConfig(command, cancellable) {
    const proc = Gio.Subprocess.new(
        [command, '+show-config'],
        Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
    const [stdout] = await proc.communicate_utf8_async(null, cancellable);
    if (!proc.get_successful())
        throw new Error(`${command} +show-config exited with ${proc.get_exit_status()}`);
    return quickTerminalSettings(parseShowConfig(stdout));
}

// The interface file Ghostty builds its window from, read out of the binary
// that is installed rather than carried as a copy, so it always matches the
// Ghostty in use and an update cannot leave a window built from a file that
// no longer describes it.
//
// The resource is compressed inside the binary, so reading it means asking
// GLib's own tool. That tool ships in glib's development package, which many
// systems do not have, and nothing here is important enough to make it a
// dependency: without it this returns null and the terminal launches as it
// always did.
//
// Synchronous on purpose, and once: it happens on the first launch, where a
// process is about to be spawned anyway, and the answer is kept.
function runSync(argv) {
    try {
        const proc = Gio.Subprocess.new(argv,
            Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
        const [, stdout] = proc.communicate_utf8(null, null);
        return proc.get_successful() ? stdout : null;
    } catch {
        return null;
    }
}

export function windowUi(command) {
    const binary = GLib.path_is_absolute(command)
        ? command
        : GLib.find_program_in_path(command);
    if (!binary || !GLib.find_program_in_path('gresource'))
        return null;
    const listing = runSync(['gresource', 'list', binary]);
    if (listing === null)
        return null;
    // Several versions of the same file can be in there, one per libadwaita
    // the build supports, so the one carrying the menu is the one to take
    // rather than the first that is named window.ui.
    for (const resource of listing.split('\n').filter(line => line.endsWith('/window.ui'))) {
        const text = runSync(['gresource', 'extract', binary, resource]);
        if (text !== null && text.includes('<menu id="tab_context_menu">'))
            return {resource, text};
    }
    return null;
}

// Watches the Ghostty config directory and its config.d drop-ins. Changes
// are coalesced into one callback; nothing runs between changes. If the
// directory does not exist yet, its parent is watched until it appears.
export class ConfigWatcher {
    constructor(onChange) {
        this._onChange = onChange;
        this._monitors = [];
        this._pending = null;
        this._dir = Gio.File.new_for_path(
            GLib.build_filenamev([GLib.get_user_config_dir(), 'ghostty']));
        this._arm();
    }

    _arm() {
        for (const monitor of this._monitors)
            monitor.cancel();
        this._monitors = [];
        if (!this._dir.query_exists(null)) {
            this._watch(this._dir.get_parent(), (monitor, file) => {
                if (file.equal(this._dir)) {
                    this._arm();
                    this._schedule();
                }
            });
            return;
        }
        this._watch(this._dir, () => this._schedule());
        this._watch(this._dir.get_child('config.d'), () => this._schedule());
    }

    _watch(file, onChanged) {
        if (!file.query_exists(null))
            return;
        const monitor = file.monitor_directory(Gio.FileMonitorFlags.NONE, null);
        monitor.connect('changed', onChanged);
        this._monitors.push(monitor);
    }

    _schedule() {
        if (this._pending)
            GLib.Source.remove(this._pending);
        this._pending = GLib.timeout_add(GLib.PRIORITY_DEFAULT, DEBOUNCE_MS, () => {
            this._pending = null;
            this._onChange();
            return GLib.SOURCE_REMOVE;
        });
    }

    destroy() {
        if (this._pending)
            GLib.Source.remove(this._pending);
        this._pending = null;
        for (const monitor of this._monitors)
            monitor.cancel();
        this._monitors = [];
    }
}
