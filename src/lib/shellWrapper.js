// The tab menu reaches Ghostty through an environment variable, and what
// Ghostty starts inherits it: a regular Ghostty opened from the terminal
// would get the menu too, and some programs print a line about it. Ghostty
// cannot be told to drop a variable it was started with, but it can be told
// which shell to run. This writes a script that forgets the variable and
// becomes the real shell. It carries the name of that shell because the name
// is what Ghostty goes by to set up its shell integration.
// No GNOME imports, unit tested.

// `command` is what Ghostty reports it runs. Only a plain path is taken:
// one with arguments, or that needs quoting, is left as the user wrote it.
export function shellWrapper(command) {
    const path = String(command ?? '').trim().replace(/^direct:/, '');
    if (!/^\/[\w./+@-]+$/.test(path) || path.endsWith('/'))
        return null;
    return {
        name: path.slice(path.lastIndexOf('/') + 1),
        script: `#!/bin/sh\n# Written by the Ghostty quick terminal extension.\nunset G_RESOURCE_OVERLAYS\nexec ${path} "$@"\n`,
    };
}

// Whether the extra arguments already say what to run, which then stands.
export function runsItsOwnCommand(extraArgs) {
    return extraArgs.some(arg => /^(--command|--initial-command)(=|$)|^-e$/.test(arg));
}
