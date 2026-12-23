// The keybinds Ghostty answers inside the terminal: which of them the
// preferences offer, and how a combination is written in Ghostty's config.
// No GNOME imports, unit tested.

const N_ = text => text;

// Ghostty's own action names, parameter included, since that is what goes
// after the `=` in a keybind.
export const KEYBIND_GROUPS = [
    {
        key: 'tabs', title: N_('Tabs'), actions: [
            {action: 'new_tab', title: N_('New Tab')},
            {action: 'close_tab:this', title: N_('Close Tab')},
            {action: 'previous_tab', title: N_('Previous tab')},
            {action: 'next_tab', title: N_('Next tab')},
            {action: 'move_tab:-1', title: N_('Move the tab left')},
            {action: 'move_tab:1', title: N_('Move the tab right')},
            {action: 'prompt_tab_title', title: N_('Change the tab title')},
        ],
    },
    {
        key: 'splits', title: N_('Splits'), actions: [
            {action: 'new_split:right', title: N_('Split right')},
            {action: 'new_split:down', title: N_('Split down')},
            {action: 'new_split:left', title: N_('Split left')},
            {action: 'new_split:up', title: N_('Split up')},
            {action: 'goto_split:previous', title: N_('Previous split')},
            {action: 'goto_split:next', title: N_('Next split')},
            {action: 'toggle_split_zoom', title: N_('Zoom the split in or out')},
            {action: 'equalize_splits', title: N_('Make the splits equal')},
        ],
    },
    {
        key: 'text', title: N_('Text'), actions: [
            {action: 'copy_to_clipboard:mixed', title: N_('Copy')},
            {action: 'paste_from_clipboard', title: N_('Paste')},
            {action: 'select_all', title: N_('Select all')},
            {action: 'start_search', title: N_('Find')},
            {action: 'increase_font_size:1', title: N_('Bigger text')},
            {action: 'decrease_font_size:1', title: N_('Smaller text')},
            {action: 'reset_font_size', title: N_('Normal text size')},
            {action: 'clear_screen', title: N_('Clear the screen')},
            {action: 'toggle_command_palette', title: N_('Command Palette')},
        ],
    },
];

const ACTIONS = KEYBIND_GROUPS.flatMap(group => group.actions.map(({action}) => action));

// `quick-terminal.conf` is read last and unbinds these, for reasons written
// there, so a keybind on one of them would never answer.
export const RESERVED_TRIGGERS = ['ctrl+enter', 'ctrl+shift+n'];

const MODIFIERS = ['ctrl', 'alt', 'shift', 'super'];

// GDK's key names and Ghostty's, for the keys that are not a character.
const KEY_NAMES = {
    Left: 'arrow_left', Right: 'arrow_right', Up: 'arrow_up', Down: 'arrow_down',
    Page_Up: 'page_up', Page_Down: 'page_down', Home: 'home', End: 'end',
    Insert: 'insert', Delete: 'delete', BackSpace: 'backspace', Return: 'enter',
    Tab: 'tab', space: 'space', Escape: 'escape',
    KP_Add: 'numpad_add', KP_Subtract: 'numpad_subtract', KP_Multiply: 'numpad_multiply',
    KP_Divide: 'numpad_divide', KP_Decimal: 'numpad_decimal', KP_Enter: 'numpad_enter',
};
for (let i = 0; i < 10; i++)
    KEY_NAMES[`KP_${i}`] = `numpad_${i}`;

const GDK_NAMES = Object.fromEntries(
    Object.entries(KEY_NAMES).map(([gdk, ghostty]) => [ghostty, gdk]));

const FUNCTION_KEY = /^f([1-9]|1\d|2[0-4])$/;

// Splits `ctrl+shift+t` into its modifiers and its key. The plus sign is
// both the separator and a key, which is what `ctrl++` is about.
function parseTrigger(trigger) {
    const text = String(trigger).trim().toLowerCase();
    const at = text.endsWith('++') ? text.length - 2 : text.lastIndexOf('+');
    const mods = at > 0 ? text.slice(0, at).split('+') : [];
    const key = at > 0 ? text.slice(at + 1) : text;
    if (key === '' || new Set(mods).size !== mods.length ||
        mods.some(mod => !MODIFIERS.includes(mod)))
        return null;
    return {mods: MODIFIERS.filter(mod => mods.includes(mod)), key: key.replace(/^digit_/, '')};
}

// One spelling per combination, so two of them can be compared.
export function normalizeTrigger(trigger) {
    const parsed = parseTrigger(trigger);
    return parsed ? [...parsed.mods, parsed.key].join('+') : '';
}

// Whether a combination can go in the config. It is written into a file read
// line by line, out of a setting any process can change, so only what is
// known to be one key with its modifiers gets through. `>` chains keys in
// Ghostty's syntax and has no other spelling. A key that types something is
// not a shortcut without a modifier that says otherwise.
export function validTrigger(trigger) {
    const parsed = parseTrigger(trigger);
    if (!parsed)
        return false;
    const {mods, key} = parsed;
    if (FUNCTION_KEY.test(key))
        return true;
    const character = [...key].length === 1 && /^[^\s\p{C}>]$/u.test(key);
    if (!character && !(key in GDK_NAMES))
        return false;
    return mods.some(mod => mod !== 'shift') ||
        (mods.length > 0 && ['insert', 'delete', 'home', 'end', 'page_up', 'page_down'].includes(key));
}

// From what GDK says about a key press to Ghostty's spelling, or null for a
// combination that cannot be one. `name` is GDK's name for the key and
// `character` what it types without modifiers, empty when it types nothing.
export function triggerFromKey({name, character = '', mods = []}) {
    const key = KEY_NAMES[name] ??
        (/^F\d+$/.test(name) ? name.toLowerCase() : character.toLowerCase());
    const trigger = [...MODIFIERS.filter(mod => mods.includes(mod)), key].join('+');
    return key !== '' && validTrigger(trigger) ? trigger : null;
}

// The other way round, for showing it: the modifiers and either GDK's name
// for the key or the character it types.
export function keyFromTrigger(trigger) {
    const parsed = parseTrigger(trigger);
    if (!parsed)
        return null;
    const {mods, key} = parsed;
    if (key in GDK_NAMES)
        return {mods, name: GDK_NAMES[key]};
    if (FUNCTION_KEY.test(key))
        return {mods, name: key.toUpperCase()};
    return [...key].length === 1 ? {mods, character: key} : null;
}

// Reads `ghostty +list-keybinds --plain`. The trigger can end in the very
// sign that separates it from the action, as in `ctrl+==increase_font_size`,
// so what is looked for is the sign an action name comes after.
export function parseKeybinds(text) {
    const binds = [];
    for (const line of String(text).split('\n')) {
        const match = /^\s*keybind\s*=\s*(\S+?)=([a-z][a-z_]*(?::.*)?)$/.exec(line.trimEnd());
        if (match && match[1] !== 'chain')
            binds.push({trigger: match[1].replace(/^(?:[a-z]+:)+/, ''), action: match[2]});
    }
    return binds;
}

const DEFAULT_PARAMETERS = {close_tab: 'this', copy_to_clipboard: 'mixed'};

function fullAction(action) {
    return action in DEFAULT_PARAMETERS ? `${action}:${DEFAULT_PARAMETERS[action]}` : action;
}

// The copy and paste keys some keyboards have mean one thing and stay as
// they are.
function isMediaKey(trigger) {
    return trigger === 'copy' || trigger === 'paste';
}

// The chosen combinations that can be written. An empty one is a choice too:
// the action answers to nothing.
function chosen(custom) {
    return ACTIONS
        .filter(action => custom[action] === '' || validTrigger(custom[action] ?? ''))
        .map(action => ({action, trigger: normalizeTrigger(custom[action])}));
}

// The config lines for the combinations chosen in the preferences. `custom`
// maps an action to its combination, `binds` is what Ghostty answers to
// without them, and `overview` the combination of the tab overview, which
// adds to whatever the user has for it instead of replacing it. Everything
// is unbound before anything is bound, since one action may be given what
// another one leaves. That includes other spellings of a combination: Ghostty
// binds both `alt+1` and `alt+digit_1`, and goes by the second one first.
export function keybindLines(custom = {}, binds = [], overview = '') {
    const choices = chosen(custom);
    const actions = new Set(choices.map(({action}) => action));
    const bound = choices.filter(({trigger}) => trigger !== '');
    if (validTrigger(overview))
        bound.push({action: 'toggle_tab_overview', trigger: normalizeTrigger(overview)});
    const triggers = new Set(bound.map(({trigger}) => trigger));
    const unbound = binds.filter(({trigger, action}) => !isMediaKey(trigger) &&
        (actions.has(fullAction(action)) || triggers.has(normalizeTrigger(trigger))));
    return [
        ...unbound.map(({trigger}) => `keybind = ${trigger}=unbind`),
        ...bound.map(({trigger, action}) => `keybind = ${trigger}=${action}`),
    ];
}

// What Ghostty ends up answering to, for the preferences to show: the same
// arithmetic as above, as a list of `{action, trigger}`.
export function effectiveKeybinds(custom = {}, binds = [], overview = '') {
    const written = parseKeybinds(keybindLines(custom, binds, overview).join('\n'));
    const gone = new Set(written.filter(({action}) => action === 'unbind').map(({trigger}) => trigger));
    return [
        ...written.filter(({action}) => action !== 'unbind'),
        ...binds.filter(({trigger}) => !gone.has(trigger) && !isMediaKey(trigger) &&
            !RESERVED_TRIGGERS.includes(normalizeTrigger(trigger))),
    ].map(({trigger, action}) => ({trigger, action: fullAction(action)}));
}
