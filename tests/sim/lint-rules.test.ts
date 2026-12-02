import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const eslint = new ESLint({ cwd: process.cwd() });

async function lintSim(code: string, filePath = 'src/sim/fixture.ts'): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return result!.messages.map((m) => m.ruleId ?? m.message);
}

describe('lint rules inside /src/sim', () => {
  it.each(['random', 'sin', 'cos', 'pow', 'exp', 'log', 'sqrt', 'atan2', 'hypot'])(
    'bans Math.%s',
    async (fn) => {
      expect(await lintSim(`export const v = Math.${fn}(1, 2);\n`)).toContain(
        'no-restricted-properties',
      );
    },
  );

  it('bans the ** operator, clocks and float arrays', async () => {
    expect(await lintSim('export const v = 2 ** 3;\n')).toContain('no-restricted-syntax');
    expect(await lintSim('export const v = Date.now();\n')).toContain('no-restricted-properties');
    expect(await lintSim('export const v = new Float32Array(4);\n')).toContain(
      'no-restricted-syntax',
    );
  });

  it('bans DOM globals and Pixi, Svelte and render imports', async () => {
    expect(await lintSim('export const v = document.title;\n')).toContain('no-restricted-globals');
    expect(await lintSim('export const v = window.innerWidth;\n')).toContain(
      'no-restricted-globals',
    );
    expect(
      await lintSim("import { Sprite } from 'pixi.js';\nexport const v = Sprite;\n"),
    ).toContain('no-restricted-imports');
    expect(await lintSim("import { mount } from 'svelte';\nexport const v = mount;\n")).toContain(
      'no-restricted-imports',
    );
    expect(
      await lintSim("import { project } from '../render/projection';\nexport const v = project;\n"),
    ).toContain('no-restricted-imports');
  });

  it('allows integer maths in /src/sim', async () => {
    expect(
      await lintSim(
        'export const v = Math.floor(7 / 2) + Math.imul(3, 4) + Math.max(1, 2) + Math.abs(-1);\n',
      ),
    ).toEqual([]);
  });

  it('does not apply the sim rules outside /src/sim', async () => {
    expect(
      await lintSim('export const v = Math.sin(1) + Math.random();\n', 'src/render/fixture.ts'),
    ).toEqual([]);
  });
});
