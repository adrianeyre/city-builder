/**
 * The joints people's art is skinned to, in bone order (the pelvis, the root, first). A skinned
 * GLB lists the joints its `_JOINTS` attribute indexes (`asset.extras.joints`); `models.ts` turns
 * those into indices into this list, which is also the order of a person's bones.
 */
export const SKIN_JOINTS: readonly string[] = [
  'pelvis',
  'spine',
  'neck',
  'shoulder_l',
  'elbow_l',
  'wrist_l',
  'shoulder_r',
  'elbow_r',
  'wrist_r',
  'hip_l',
  'knee_l',
  'ankle_l',
  'hip_r',
  'knee_r',
  'ankle_r',
];

/**
 * Maps a GLB's own joint list onto `SKIN_JOINTS`: entry i is the index in `SKIN_JOINTS` of the
 * GLB's joint i (0, the pelvis, for a joint the game does not know).
 */
export function jointMap(names: readonly unknown[]): Uint8Array {
  const out = new Uint8Array(names.length);
  names.forEach((n, i) => {
    const k = typeof n === 'string' ? SKIN_JOINTS.indexOf(n) : -1;
    out[i] = k < 0 ? 0 : k;
  });
  return out;
}
