/**
 * The tool menu shows a 3D render of every tool (rendered in the private art repo, exported to
 * `assets/icons/`), the rail shows one per group, and the Bridge picker one per Bridge type.
 */
import { describe, expect, it } from 'vitest';
import { BRIDGE_IDS } from '../../src/data/transport';
import { PLACEABLE_KINDS } from '../../src/sim/placeables';
import { bridgeIconName, iconImage, iconNames } from '../../src/ui/icons';
import { TOOL_BUTTONS, TOOL_GROUPS, toolName } from '../../src/ui/tools';

describe('3D tool icons', () => {
  it('has a render, at 1x and 2x, for every tool in the menu', () => {
    for (const tool of TOOL_BUTTONS.keys()) {
      const image = iconImage(tool);
      expect(image, tool).not.toBeNull();
      expect(image!.srcset, tool).toContain(' 2x');
    }
  });

  it('has a render for every rail group, every Bridge type and the underground view', () => {
    for (const group of TOOL_GROUPS) expect(iconImage(group.iconTool), group.id).not.toBeNull();
    for (const id of BRIDGE_IDS) expect(iconImage(bridgeIconName(id)), id).not.toBeNull();
    expect(iconImage('underground')).not.toBeNull();
    expect(bridgeIconName('brickArchViaduct')).toBe('bridge-brick-arch-viaduct');
  });

  it('ships no icon that nothing uses', () => {
    const used = new Set<string>([
      ...TOOL_BUTTONS.keys(),
      ...BRIDGE_IDS.map(bridgeIconName),
      'underground',
    ]);
    expect(iconNames().filter((name) => !used.has(name))).toEqual([]);
  });
});

describe('tool menu', () => {
  it('offers every placeable Building exactly once', () => {
    const tools = TOOL_GROUPS.flatMap((group) => group.tools.map((t) => t.tool));
    expect(new Set(tools).size).toBe(tools.length);
    for (const name of Object.keys(PLACEABLE_KINDS)) expect(tools, name).toContain(name);
  });

  it('has the 50 Buildings added with the 3D menu, the 50 added after, 21 power plants and pumps and the 10 attractions', () => {
    expect(Object.keys(PLACEABLE_KINDS)).toHaveLength(18 + 50 + 50 + 21 + 10);
  });

  it('has a distinct name for every Building in the menu', () => {
    const labels = TOOL_GROUPS.flatMap((group) => group.tools.map((t) => t.label));
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('tool names in messages', () => {
  it('are lower case, keeping acronyms and proper words', () => {
    expect(toolName('waterPump')).toBe('water pump');
    expect(toolName('childrensHospital')).toBe("children's hospital");
    expect(toolName('bmxTrack')).toBe('BMX track');
    expect(toolName('japaneseGarden')).toBe('Japanese garden');
    expect(toolName('hinduTemple')).toBe('Hindu temple');
    expect(toolName('pumpingStation')).toBe('Victorian pumping station');
  });
});
