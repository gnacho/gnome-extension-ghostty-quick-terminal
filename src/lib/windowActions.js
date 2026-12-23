// Ghostty's own menu, for a window that has no title bar to hang it on.
//
// GTK publishes every window action on the session bus and tells the
// compositor where to find them, which is how a desktop draws an
// application's menu without the application drawing it. Mutter keeps both
// halves on the window, so the shell can activate an action by name without
// hunting the bus for the process it started.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

// Named as Ghostty names them in its own command palette, so the two agree.
// The tab overview is missing on purpose: Ghostty does not publish an action
// for it, and the command palette is the way to it with a pointer.
// The labels go through gettext in the menu, which cannot see them from
// here: they are marked for extraction instead, since this module is unit
// tested and takes no GNOME imports beyond the bus.
const N_ = text => text;

// Closing a tab takes a parameter, and without one Ghostty does nothing at
// all: `src/apprt/gtk/class/window.zig` registers `close-tab` with a string
// variant type and logs `win.close-tab called without a parameter` when it
// arrives empty. The string is a `CloseTabMode`, one of `this`, `other` or
// `right`, and `this` is what Ghostty's own menu passes.
//
// All three act on the tab that is selected, which is the right tab here:
// this menu hangs off the panel and acts on the window as a whole. The menu
// a tab opens is a different matter, and `lib/tabMenu.js` says why it leaves
// closing out.
export const WINDOW_ACTIONS = [
    {action: 'new-tab', label: N_('New Tab')},
    {action: 'close-tab', target: 'this', label: N_('Close Tab')},
    {action: 'prompt-tab-title', label: N_('Change Tab Title…')},
    {action: 'split-right', label: N_('Split Right')},
    {action: 'split-left', label: N_('Split Left')},
    {action: 'split-down', label: N_('Split Down')},
    {action: 'split-up', label: N_('Split Up')},
    {action: 'toggle-command-palette', label: N_('Command Palette')},
];

// Where the actions of a window live, or null when the window is not a GTK
// application window or has not published them yet.
export function actionTarget(window) {
    if (!window)
        return null;
    const name = window.get_gtk_unique_bus_name?.();
    const path = window.get_gtk_window_object_path?.();
    if (!name || !path)
        return null;
    return {name, path};
}

// The parameters an action is activated with: none for most of them, and one
// string for the few that take one. Built here rather than at the call site
// so the table above is the only place that decides.
export function actionParameters(target) {
    return target === undefined ? [] : [GLib.Variant.new_string(target)];
}

// Fire and forget: the reply says nothing a menu item can act on, and an
// action Ghostty has dropped is a no-op rather than an error worth showing.
export function activateWindowAction(window, action, target) {
    const where = actionTarget(window);
    if (!where)
        return false;
    Gio.DBus.session.call(
        where.name, where.path, 'org.gtk.Actions', 'Activate',
        new GLib.Variant('(sava{sv})', [action, actionParameters(target), {}]),
        null, Gio.DBusCallFlags.NONE, -1, null, null);
    return true;
}
