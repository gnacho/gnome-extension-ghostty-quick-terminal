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

export const WINDOW_ACTIONS = [
    {action: 'new-tab', label: N_('New Tab')},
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

// Fire and forget: the reply says nothing a menu item can act on, and an
// action Ghostty has dropped is a no-op rather than an error worth showing.
export function activateWindowAction(window, action) {
    const target = actionTarget(window);
    if (!target)
        return false;
    Gio.DBus.session.call(
        target.name, target.path, 'org.gtk.Actions', 'Activate',
        new GLib.Variant('(sava{sv})', [action, [], {}]),
        null, Gio.DBusCallFlags.NONE, -1, null, null);
    return true;
}
