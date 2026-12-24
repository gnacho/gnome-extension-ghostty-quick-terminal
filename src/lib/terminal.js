// The window state machine. Owns one Ghostty client and its window, and
// does what a layer shell would: placement, stacking, workspaces, show and
// hide with a slide.

import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Meta from 'gi://Meta';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {WorkspaceGroup} from 'resource:///org/gnome/shell/ui/workspaceAnimation.js';

import {
    clampFraction,
    handleRect,
    hiddenState,
    sameRect,
    sizePercentFromPointer,
    sizePercentFromRect,
    spanPercentFromRect,
    stepPercent,
    targetRect,
} from './geometry.js';
import {DEFAULT_CONFIG} from './ghosttyConfig.js';
import {resolveMonitor} from './monitors.js';
import {ResizeHandle} from './resizeHandle.js';
import {isWlClipboard, looksLikeWlClipboard} from './wlclipboard.js';

const FIXUP_LIMIT = 10;

const RESIZE_GRAB_OPS = new Set([
    Meta.GrabOp.RESIZING_NW,
    Meta.GrabOp.RESIZING_N,
    Meta.GrabOp.RESIZING_NE,
    Meta.GrabOp.RESIZING_E,
    Meta.GrabOp.RESIZING_SW,
    Meta.GrabOp.RESIZING_S,
    Meta.GrabOp.RESIZING_SE,
    Meta.GrabOp.RESIZING_W,
    Meta.GrabOp.KEYBOARD_RESIZING_UNKNOWN,
    Meta.GrabOp.KEYBOARD_RESIZING_NW,
    Meta.GrabOp.KEYBOARD_RESIZING_N,
    Meta.GrabOp.KEYBOARD_RESIZING_NE,
    Meta.GrabOp.KEYBOARD_RESIZING_E,
    Meta.GrabOp.KEYBOARD_RESIZING_SW,
    Meta.GrabOp.KEYBOARD_RESIZING_S,
    Meta.GrabOp.KEYBOARD_RESIZING_SE,
    Meta.GrabOp.KEYBOARD_RESIZING_W,
]);

const activeTerminals = new Set();
let originalShouldShowWindow = null;

function patchWorkspaceAnimation() {
    if (originalShouldShowWindow)
        return;
    originalShouldShowWindow = WorkspaceGroup.prototype._shouldShowWindow;
    WorkspaceGroup.prototype._shouldShowWindow = function (window) {
        for (const terminal of activeTerminals) {
            if (terminal.ownsWindow(window) && !terminal.visible)
                return false;
        }
        return originalShouldShowWindow.call(this, window);
    };
}

function unpatchWorkspaceAnimation() {
    if (!originalShouldShowWindow)
        return;
    WorkspaceGroup.prototype._shouldShowWindow = originalShouldShowWindow;
    originalShouldShowWindow = null;
}

export class QuickTerminal {
    constructor({settings, launch, onVisibility = null, onFocus = null, isCompanion = () => false}) {
        this._settings = settings;
        this._launch = launch;
        this._onVisibility = onVisibility;
        this._onFocus = onFocus;
        this._isCompanion = isCompanion;
        this._config = DEFAULT_CONFIG;
        this._client = null;
        this._window = null;
        this._actor = null;
        this._target = null;
        this._state = 'hidden';
        this._fixup = null;
        this._unmanagedId = 0;
        this._sizeChangedId = 0;
        this._posChangedId = 0;
        this._actorDestroyId = 0;
        this._mapId = 0;
        this._dragPercent = null;
        this._focusCheck = null;
        this._returnFocus = null;
        this._clipboardWatch = new Map();
        this._handle = new ResizeHandle({
            onResize: (x, y) => this._onHandleResize(x, y),
            onResizeEnd: cancelled => this._onHandleResizeEnd(cancelled),
        });
        this._windowCreatedId = global.display.connect('window-created',
            (display, window) => this._onWindowCreated(window));
        this._focusId = global.display.connect('notify::focus-window',
            () => this._onFocusChanged());
        // This also covers monitors being plugged or unplugged, which is
        // what re-resolves a `monitor` setting naming a connector: Mutter
        // reloads the work areas when the monitors change, and that is what
        // emits this.
        this._workareasId = global.display.connect('workareas-changed',
            () => this._place());
        this._restackedId = global.display.connect('restacked',
            () => this._syncHandle());
        this._grabOpBeginId = global.display.connect('grab-op-begin',
            (display, window, op) => this._onGrabOpBegin(window, op));
        this._grabOpEndId = global.display.connect('grab-op-end',
            (display, window, op) => this._onGrabOpEnd(window, op));
        activeTerminals.add(this);
        patchWorkspaceAnimation();
    }

    // One place for the state so a change of visibility can be announced.
    _setState(state) {
        if (this._state === state)
            return;
        const was = this.visible;
        this._state = state;
        if (this.visible !== was)
            this._onVisibility?.(this.visible);
        this._onFocus?.(this.focused);
    }

    get visible() {
        return this._state === 'visible' || this._state === 'showing';
    }

    // On screen and the window the keyboard goes to.
    get focused() {
        return this.visible && this._window !== null &&
            global.display.focus_window === this._window;
    }

    get autohide() {
        return this._config.autohide;
    }

    get hasWindow() {
        return this._window !== null;
    }

    get window() {
        return this._window;
    }

    get windowId() {
        return this._window ? this._window.get_id() : null;
    }

    ownsWindow(window) {
        if (!window)
            return false;
        return this._window === window || Boolean(this._client?.alive && this._client.ownsWindow(window));
    }

    setConfig(config) {
        this._config = config;
        this._place();
    }

    // Re-applies placement after the size setting changed.
    replace() {
        this._place();
    }

    // Asks a running terminal to read its configuration again. Nothing to do
    // when there is none: the next one starts with the new file.
    reloadConfig() {
        this._client?.reloadConfig();
    }

    // Fills the work area and puts the terminal back. Like the resize, it
    // only acts on a focused terminal.
    toggleMaximize() {
        if (!this._window || this._state !== 'visible' || !this._window.has_focus())
            return;
        this._settings.set_boolean('maximize', !this._settings.get_boolean('maximize'));
    }

    // Keyboard resize. It only acts on a focused terminal, so the binding
    // leaves the size alone while the drop-down is hidden or in the back.
    adjustSize(delta) {
        if (!this._window || this._state !== 'visible' || !this._window.has_focus())
            return;
        if (this._settings.get_boolean('maximize'))
            return;
        const current = this._settings.get_int('size');
        const percent = stepPercent(current, delta);
        if (percent !== current)
            this._settings.set_int('size', percent);
    }

    // Adopts a client launched earlier, for instance before a screen lock.
    adopt(client, {visible, windowId} = {}) {
        this._client = client;
        client.onExit = () => this._onClientExit(client);
        this._adoptOwnedWindow(null, {visible, windowId});
    }

    // Takes the window the client owns, preferring the parked window id, then
    // an inhibited window, then the first owned window left. Used after a lock
    // and when the current window closes while the process has another one.
    // A window that is on its way out is still listed at that moment.
    _adoptOwnedWindow(closing = null, {visible, windowId} = {}) {
        if (!this._client?.alive)
            return;
        const owned = global.get_window_actors()
            .filter(a => a.meta_window !== closing && this._client.ownsWindow(a.meta_window));
        const actor = (windowId != null && owned.find(a => a.meta_window.get_id() === windowId)) ||
            owned.find(a => a.meta_window.is_mapped_inhibited()) ||
            owned[0];
        if (!actor)
            return;
        const window = actor.meta_window;
        this._attach(window);
        // `_setState` rather than an assignment, here and below: it is what
        // tells the bus property and the panel icon that the terminal came
        // or went, and adopting a parked window is one of the moments they
        // would otherwise be left saying the opposite.
        if (visible === false) {
            this._setState('hidden');
            this._setActorState(hiddenState(this._config.position, this._target));
            this._setHidden(true);
            if (global.display.focus_window === window)
                this._restoreFocus();
        } else if (visible === true) {
            this._setState('visible');
            this._setActorState({x: 0, y: 0, opacity: 255});
            this._setHidden(false);
            this._syncHandle();
        } else {
            this._setState(actor.visible && !window.is_mapped_inhibited() ? 'visible' : 'hidden');
            if (this._state === 'visible')
                this._syncHandle();
            else
                this._setHidden(true);
        }
    }

    toggle() {
        if (this.visible && this._window.has_focus())
            this.hide();
        else
            this.show();
    }

    show() {
        if (!this._client?.alive) {
            let client;
            try {
                client = this._launch();
            } catch (e) {
                this._setState('hidden');
                console.warn(`Ghostty Quick Terminal: could not launch Ghostty: ${e.message}`);
                return;
            }
            this._client = client;
            this._setState('launching');
            client.onExit = () => this._onClientExit(client);
            return;
        }
        if (!this._window) {
            // Our own launch is still on its way. Otherwise the process
            // outlived its last window, for instance under Ghostty's
            // quit-after-last-window-closed-delay, and would never map
            // another one; replace it.
            if (this._state === 'launching')
                return;
            this._client.terminate();
            this._client = null;
            this.show();
            return;
        }

        const window = this._window;
        const actor = this._actor;
        this._handle.hide();
        this._place();
        actor.remove_all_transitions();
        // Focus goes back here on the next hide unless it moves on its own
        // first, as it does under autohide.
        const focus = global.display.focus_window;
        if (focus && focus !== window)
            this._returnFocus = focus;
        const wasVisible = this.visible;
        this._setState('showing');
        if (!wasVisible)
            this._setActorState(hiddenState(this._config.position, this._target));
        // Mutter shows the window and its actor on its next visibility pass.
        // Activating the window runs that pass at once, so focus lands on a
        // showing window.
        this._setHidden(false);
        Main.activateWindow(window);
        this._ease({x: 0, y: 0, opacity: 255}, Clutter.AnimationMode.EASE_OUT_QUAD,
            () => {
                if (this._window !== window || this._state !== 'showing')
                    return;
                this._setState('visible');
                this._syncHandle();
            });
    }

    hide() {
        if (!this._window || this._state === 'hidden' || this._state === 'hiding')
            return;
        const window = this._window;
        const actor = this._actor;
        this._setState('hiding');
        this._dragPercent = null;
        this._handle.hide();
        actor.remove_all_transitions();
        this._ease(hiddenState(this._config.position, this._target), Clutter.AnimationMode.EASE_IN_QUAD,
            () => this._completeHide(window));
    }

    // Finishes a hide after the slide. The window can go away mid-slide, so
    // it is only touched while it is still ours.
    //
    // The workspace switch animation builds clones of windows on all
    // workspaces. Filtering the hidden terminal out of WorkspaceGroup keeps
    // Clutter from instantiating a clone, avoiding degenerate 0x0 clips that
    // corrupt Mutter damage tracking. See ADR 0006.
    _completeHide(window) {
        if (this._window !== window || this._state !== 'hiding')
            return;
        this._setHidden(true);
        this._setState('hidden');
        this._restoreFocus();
    }

    // Hides the window by inhibiting its mapped state, which Mutter treats
    // much like minimising: the window stops showing and its actor stays
    // hidden.
    // The shell and other extensions read that state, so a hidden terminal
    // does not count as a window on screen. Minimising itself is refused for
    // a skip-taskbar window. See ADR 0004 and 0008.
    //
    // Nothing else inhibits this window, so its inhibited state says whether
    // the extension holds the inhibit, also across a lock.
    _setHidden(hidden) {
        if (this._window.is_mapped_inhibited() === hidden)
            return;
        if (hidden)
            this._window.inhibit_mapped();
        else
            this._window.uninhibit_mapped();
    }

    // Hands focus back to the window that had it before the terminal was
    // shown, or the most recent other window on the active workspace if that
    // one is gone or elsewhere. Autohide moves focus on its own, in that case
    // it stays put. The terminal is never left focused while hidden, so with
    // nothing eligible on the active workspace focus is cleared and keys
    // reach the shell without switching workspaces.
    _restoreFocus() {
        const previous = this._returnFocus;
        this._returnFocus = null;
        const focus = global.display.focus_window;
        if (focus && focus !== this._window)
            return;
        const activeWorkspace = global.workspace_manager.get_active_workspace();
        const actors = global.get_window_actors();
        const eligible = window => window &&
            window !== this._window &&
            !window.minimized &&
            window.located_on_workspace(activeWorkspace) &&
            actors.some(a => a.meta_window === window && a.visible);
        const target = eligible(previous)
            ? previous
            : global.display.get_tab_list(Meta.TabList.NORMAL, activeWorkspace)
                .find(w => eligible(w));
        if (target)
            target.activate(global.get_current_time());
        else
            global.display.unset_input_focus(global.get_current_time());
    }

    // Releases everything. Returns the client so the caller can decide
    // whether it lives on.
    destroy({keepHidden = false} = {}) {
        global.display.disconnect(this._windowCreatedId);
        global.display.disconnect(this._focusId);
        global.display.disconnect(this._workareasId);
        global.display.disconnect(this._restackedId);
        global.display.disconnect(this._grabOpBeginId);
        global.display.disconnect(this._grabOpEndId);
        this._cancelFocusCheck();
        for (const window of [...this._clipboardWatch.keys()])
            this._unwatchClipboard(window);
        if (this._actor) {
            try {
                this._actor.remove_all_transitions();
                this._setActorState({x: 0, y: 0, opacity: 255});
            } catch {
                // The actor can already be disposed.
            }
        }
        // A terminal that is not visible ends up hidden. Across a lock it is
        // parked that way; otherwise its process is terminated next, and
        // showing the window first would only flash it on screen until the
        // process exits.
        if ((keepHidden || !this.visible) && this._window)
            this._setHidden(true);
        this._detach();
        this._handle.destroy();
        this._handle = null;
        const client = this._client;
        if (client)
            client.onExit = null;
        this._client = null;
        activeTerminals.delete(this);
        if (activeTerminals.size === 0)
            unpatchWorkspaceAnimation();
        return client;
    }

    _ease(state, mode, onComplete) {
        const duration = this._config.animationMs;
        if (duration === 0) {
            this._setActorState(state);
            onComplete();
            return;
        }
        this._actor.ease({
            translation_x: state.x,
            translation_y: state.y,
            opacity: state.opacity,
            duration,
            mode,
            onComplete,
        });
    }

    _setActorState({x, y, opacity}) {
        this._actor.translation_x = x;
        this._actor.translation_y = y;
        this._actor.opacity = opacity;
    }

    _onWindowCreated(window) {
        if (this._window && this.visible && this._window.above)
            this._watchClipboard(window);
        if (this._window || !this._client?.ownsWindow(window))
            return;
        this._attach(window, {place: false});
        // Take over the first map: skip the shell's zoom and slide instead.
        Main.wm.skipNextEffect(this._actor);
        this._setActorState(hiddenState(this._config.position, this._target));
        this._mapId = global.window_manager.connect('map', (wm, actor) => {
            if (actor !== this._actor)
                return;
            global.window_manager.disconnect(this._mapId);
            this._mapId = 0;
            this._setState('hidden');
            this.show();
        });
    }

    _attach(window, {place = true} = {}) {
        this._window = window;
        this._actor = window.get_compositor_private();
        window.hide_from_window_list();
        if (!window.is_on_all_workspaces())
            window.stick();
        if (!window.above)
            window.make_above();
        this._unmanagedId = window.connect('unmanaged', () => this._onUnmanaged());
        this._sizeChangedId = window.connect('size-changed', () => this._syncHandle());
        this._posChangedId = window.connect('position-changed', () => this._syncHandle());
        // Mutter disposes the window actor before emitting unmanaged on the
        // window, so clear actor handles before _detach tries to disconnect.
        this._actorDestroyId = this._actor.connect('destroy', () => {
            this._actor = null;
            this._actorDestroyId = 0;
        });
        if (place)
            this._place();
        else
            this._target = this._computeTarget();
    }

    _onUnmanaged() {
        const closing = this._window;
        this._detach();
        this._adoptOwnedWindow(closing);
    }

    _detach() {
        this._dragPercent = null;
        this._handle.hide();
        if (this._mapId)
            global.window_manager.disconnect(this._mapId);
        this._mapId = 0;
        this._disarmFixup();
        if (this._window && this._unmanagedId)
            this._window.disconnect(this._unmanagedId);
        this._unmanagedId = 0;
        if (this._window && this._sizeChangedId)
            this._window.disconnect(this._sizeChangedId);
        this._sizeChangedId = 0;
        if (this._window && this._posChangedId)
            this._window.disconnect(this._posChangedId);
        this._posChangedId = 0;
        if (this._actor && this._actorDestroyId)
            this._actor.disconnect(this._actorDestroyId);
        this._actorDestroyId = 0;
        this._window = null;
        this._actor = null;
        this._target = null;
        this._returnFocus = null;
        this._setState('hidden');
    }

    _onClientExit(client) {
        if (client !== this._client)
            return;
        this._client = null;
        if (this._state === 'launching')
            this._setState('hidden');
    }

    _monitorIndex() {
        return resolveMonitor(this._settings.get_string('monitor'), this._monitorContext());
    }

    // Connector names are indexed by monitor so a setting naming an output
    // survives replugging, and reads as that output in the preferences.
    _monitorContext() {
        const manager = global.backend.get_monitor_manager();
        const count = global.display.get_n_monitors();
        const connectors = new Array(count).fill('');
        for (const monitor of manager.get_monitors()) {
            const connector = monitor.get_connector();
            const index = manager.get_monitor_for_connector(connector);
            if (index >= 0 && index < count)
                connectors[index] = connector;
        }
        // With the terminal itself focused this reads as the monitor it is
        // already on, which is what a re-place should keep.
        const focus = global.display.focus_window;
        return {
            screen: this._config.screen,
            primary: Main.layoutManager.primaryIndex,
            pointer: global.display.get_current_monitor(),
            focused: focus ? focus.get_monitor() : -1,
            connectors,
        };
    }

    // `percent` stands in for the size setting while the edge is dragged.
    _sizedRect(workArea, percent = this._settings.get_int('size')) {
        return targetRect(workArea, this._config.position,
            clampFraction(percent),
            clampFraction(this._settings.get_int('span')),
            this._settings.get_string('alignment'));
    }

    _computeTarget(monitor = this._monitorIndex()) {
        const workArea = Main.layoutManager.getWorkAreaForMonitor(monitor);
        // Maximized is a state of its own rather than a size of 100: the
        // size and span keep their values, so turning it off puts the
        // terminal back without anything having to remember them.
        if (this._settings.get_boolean('maximize'))
            return targetRect(workArea, this._config.position, 1, 1);
        return this._sizedRect(workArea);
    }

    _place() {
        if (!this._window)
            return;
        const monitor = this._monitorIndex();
        this._target = this._computeTarget(monitor);
        if (this._mapId !== 0)
            return;
        if (this._window.get_monitor() !== monitor)
            this._window.move_to_monitor(monitor);
        this._applyGeometry();
    }

    // Mutter decides the geometry of a maximized or fullscreen window
    // itself: constrain_maximization hands it the whole work area and
    // overrules move_resize_frame (mutter core/constraints.c), so the size
    // and the span would do nothing at all. Ghostty asks for either through
    // its own `maximize` and `fullscreen` settings or its keybinds, so take
    // the window back before placing it. Wayland has no partial
    // maximization, which is why is_maximized is the whole test here.
    _unconstrain() {
        if (this._window.is_fullscreen())
            this._window.unmake_fullscreen();
        if (this._window.is_maximized())
            this._window.unmaximize();
    }

    // Wayland clients own their size, so keep asking until the frame
    // matches, then stop listening.
    _applyGeometry() {
        this._unconstrain();
        if (sameRect(this._window.get_frame_rect(), this._target)) {
            this._disarmFixup();
            this._syncHandle();
            return;
        }
        const {x, y, width, height} = this._target;
        this._window.move_resize_frame(false, x, y, width, height);
        if (sameRect(this._window.get_frame_rect(), this._target)) {
            this._disarmFixup();
            this._syncHandle();
            return;
        }
        if (this._fixup)
            return;
        this._fixup = {attempts: 0, ids: []};
        for (const signal of ['size-changed', 'position-changed']) {
            this._fixup.ids.push(this._window.connect(signal, () => {
                if (++this._fixup.attempts > FIXUP_LIMIT)
                    this._disarmFixup();
                else
                    this._applyGeometry();
            }));
        }
    }

    _disarmFixup() {
        if (!this._fixup)
            return;
        for (const id of this._fixup.ids)
            this._window.disconnect(id);
        this._fixup = null;
    }

    _syncHandle() {
        if (!this._window || !this._actor || this._state !== 'visible' || this._handle.dragging)
            return;
        // Maximized there is no size to drag: a drag would write one and the
        // placement would hand the whole work area back, which is a control
        // that looks broken. The resize shortcuts stand down for the same
        // reason.
        if (this._settings.get_boolean('maximize')) {
            this._handle.hide();
            return;
        }
        const monitor = this._window.get_monitor();
        const workArea = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const rect = this._window.get_frame_rect();
        this._handle.update(this._actor, handleRect(workArea, rect, this._config.position));
        this._handle.show();
    }

    _onHandleResize(pointerX, pointerY) {
        if (!this._window)
            return;
        const monitor = this._window.get_monitor();
        const workArea = Main.layoutManager.getWorkAreaForMonitor(monitor);
        const percent = sizePercentFromPointer(workArea, this._config.position, pointerX, pointerY);
        const rect = this._sizedRect(workArea, percent);
        if (this._target && sameRect(rect, this._target))
            return;
        this._disarmFixup();
        this._dragPercent = percent;
        this._target = rect;
        this._window.move_resize_frame(true, rect.x, rect.y, rect.width, rect.height);
    }

    _onHandleResizeEnd(cancelled) {
        const percent = this._dragPercent;
        this._dragPercent = null;
        if (!this._window)
            return;
        if (cancelled || percent === null) {
            this._place();
            return;
        }
        if (percent !== this._settings.get_int('size'))
            this._settings.set_int('size', percent);
        else
            this._place();
    }

    _onGrabOpBegin(window, op) {
        if (window !== this._window || !RESIZE_GRAB_OPS.has(op))
            return;
        this._disarmFixup();
        this._handle.hide();
    }

    _onGrabOpEnd(window, op) {
        if (window !== this._window || !RESIZE_GRAB_OPS.has(op))
            return;
        const workArea = Main.layoutManager.getWorkAreaForMonitor(window.get_monitor());
        const rect = window.get_frame_rect();
        const position = this._config.position;
        const percent = sizePercentFromRect(workArea, rect, position);
        const span = spanPercentFromRect(workArea, rect, position);
        let changed = false;
        // Dragging a maximized window is asking for a size again.
        if (this._settings.get_boolean('maximize')) {
            this._settings.set_boolean('maximize', false);
            changed = true;
        }
        if (percent !== this._settings.get_int('size')) {
            this._settings.set_int('size', percent);
            changed = true;
        }
        // A centered terminal takes both axes from the size, so there is no
        // span to read back from it.
        if (position !== 'center' && span !== this._settings.get_int('span')) {
            this._settings.set_int('span', span);
            changed = true;
        }
        if (!changed)
            this._place();
    }

    _onFocusChanged() {
        this._cancelFocusCheck();
        this._onFocus?.(this.focused);
        if (this._state === 'hidden') {
            if (global.display.focus_window === this._window)
                this._restoreFocus();
            return;
        }
        if (!this.visible || !this._config.autohide || this._handle.dragging)
            return;
        const focus = global.display.focus_window;
        if (!focus || focus === this._window || focus.get_transient_for() === this._window)
            return;
        // Changing a setting is not leaving the terminal it applies to.
        if (this._isCompanion(focus))
            return;
        if (!looksLikeWlClipboard(focus)) {
            this.hide();
            return;
        }
        // A clipboard tool borrowing focus for an instant is not the user
        // leaving. Confirm before deciding, and let a newer focus change win.
        const check = new Gio.Cancellable();
        this._focusCheck = check;
        isWlClipboard(focus, check).then(clipboard => {
            if (this._focusCheck !== check)
                return;
            this._focusCheck = null;
            if (!clipboard && this.visible)
                this.hide();
        }).catch(e => {
            if (!(e instanceof GLib.Error && e.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED)))
                console.warn(`Ghostty Quick Terminal: focus check failed: ${e.message}`);
        });
    }

    _cancelFocusCheck() {
        this._focusCheck?.cancel();
        this._focusCheck = null;
    }

    // While the terminal is above, a wl-clipboard surface can map without
    // ever receiving focus, and wl-copy then hangs. Hand it the focus.
    _watchClipboard(window) {
        // Watching a window twice would leave the first watch's handlers
        // connected with nobody holding their ids.
        if (this._clipboardWatch.has(window))
            return;
        const watch = {ids: [], cancellable: null};
        const check = () => {
            if (watch.cancellable || !looksLikeWlClipboard(window))
                return;
            watch.cancellable = new Gio.Cancellable();
            isWlClipboard(window, watch.cancellable).then(clipboard => {
                this._unwatchClipboard(window);
                if (clipboard && !window.is_hidden())
                    window.focus(global.get_current_time());
            }).catch(() => {});
        };
        watch.ids.push(window.connect('notify::title', check));
        // Once shown under any other title it is an ordinary window.
        watch.ids.push(window.connect('shown', () => {
            if (looksLikeWlClipboard(window))
                check();
            else if (!watch.cancellable)
                this._unwatchClipboard(window);
        }));
        watch.ids.push(window.connect('unmanaged', () => this._unwatchClipboard(window)));
        this._clipboardWatch.set(window, watch);
        check();
    }

    _unwatchClipboard(window) {
        const watch = this._clipboardWatch.get(window);
        if (!watch)
            return;
        watch.cancellable?.cancel();
        for (const id of watch.ids)
            window.disconnect(id);
        this._clipboardWatch.delete(window);
    }
}
