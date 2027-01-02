import { expect, jest, test } from '@jest/globals';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const check = readFileSync(new URL('../src/check-node.js', import.meta.url), 'utf8');

function checkRuntime(version, globals = {}, versions = {}) {
    const exit = jest.fn();
    const error = jest.fn();
    runInNewContext(check, {
        process: { versions: { node: version, ...versions }, version: `v${version}`, exit },
        console: { error },
        ...globals,
    });
    return { exit, error };
}

test('the minimum matches the package engine and the preferred runtime starts', () => {
    const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    expect(manifest.engines.node).toBe('>= 24');
    expect(checkRuntime('24.0.0').exit).not.toHaveBeenCalled();
    expect(checkRuntime('26.0.0').exit).not.toHaveBeenCalled();
});

test('older runtimes get upgrade instructions before startup', () => {
    const { exit, error } = checkRuntime('22.24.0');
    expect(exit).toHaveBeenCalledWith(1);
    expect(error).toHaveBeenCalledWith(expect.stringContaining('Node.js 24'));
    expect(error).toHaveBeenCalledWith(expect.stringContaining('v22.24.0'));
    expect(checkRuntime('23.11.1').exit).toHaveBeenCalledWith(1);
});

test('the Deno launcher does not depend on its emulated Node version', () => {
    expect(checkRuntime('20.0.0', { Deno: {} }).exit).not.toHaveBeenCalled();
});

test('the Bun launcher does not depend on its emulated Node version', () => {
    expect(checkRuntime('22.6.0').exit).toHaveBeenCalledWith(1);
    const { exit, error } = checkRuntime('22.6.0', {}, { bun: '1.2.14' });
    expect(exit).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
});
