// Mirrors the rules GNOME Shell applies to its own extensions, as the
// extensions.gnome.org review guidelines recommend.
import {defineConfig} from '@eslint/config-helpers';
import gnome from 'eslint-config-gnome';

export default defineConfig([
    {
        ignores: ['dist/', 'build/', 'node_modules/'],
    },
    gnome.configs.recommended,
    {
        rules: {
            camelcase: ['error', {properties: 'never'}],
            'consistent-return': 'error',
            'eqeqeq': ['error', 'smart'],
            'key-spacing': ['error', {mode: 'minimum', beforeColon: false, afterColon: true}],
            'prefer-arrow-callback': 'error',
            'prefer-const': ['error', {destructuring: 'all'}],
            // A preferences window is only built when someone opens it, so
            // a row referenced before its `const` runs is a crash nothing
            // else catches until the harness opens the window ten minutes
            // later. Functions and classes are left alone: hoisting them is
            // deliberate and the existing code relies on it.
            'no-use-before-define': ['error', {
                functions: false,
                classes: false,
                variables: true,
            }],
        },
    },
    {
        files: ['src/**/*.js'],
        languageOptions: {
            globals: {
                global: 'readonly',
            },
        },
    },
]);
