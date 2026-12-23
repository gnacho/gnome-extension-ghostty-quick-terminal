// The extra arguments as one line of text and back. Unit tested.

import GLib from 'gi://GLib';

// Quoted only where it matters, so the usual `--font-size=12` reads as typed.
export function formatArgs(args) {
    return args
        .map(arg => /^[\w@%+=:,./-]+$/.test(arg) ? arg : GLib.shell_quote(arg))
        .join(' ');
}

// Null when the text is not a list of arguments, such as with a quote left
// open, which is for the caller to report rather than to take as none.
export function parseArgs(text) {
    if (text.trim() === '')
        return [];
    try {
        return GLib.shell_parse_argv(text)[1];
    } catch {
        return null;
    }
}
