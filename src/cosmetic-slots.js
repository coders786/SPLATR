/** Appearances are saved and rendered as chosen, but never enter combat rules.
 * Keep these slot names stable: older saves and presets use the same IDs. */
// `world` is GONE. Worlds are earned by clearing twelve levels (scene passes
// were retired with a full refund — see scene-migration.js), so the slot no
// longer exists to be equipped, priced or saved. Keep the other two names
// stable: older saves and presets use the same IDs.
export const COSMETIC_SLOTS = Object.freeze(['eyes', 'dash']);
export const isCosmeticSlot = slot => COSMETIC_SLOTS.includes(slot);
