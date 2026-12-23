// Ghostty's own window actions, called from the shell.
//
// GTK publishes every window action on the session bus and tells the
// compositor where to find them, which is how a desktop draws an
// application's menu without the application drawing it. Mutter keeps both
// halves on the window, so the shell can activate an action by name without
// hunting the bus for the process it started.

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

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
    const where = actionTarget(window);
    if (!where)
        return false;
    Gio.DBus.session.call(
        where.name, where.path, 'org.gtk.Actions', 'Activate',
        new GLib.Variant('(sava{sv})', [action, [], {}]),
        null, Gio.DBusCallFlags.NONE, -1, null, null);
    return true;
}
