/**
 * Host half of the terminal touch copy bundle.
 *
 * The feature is browser-only: a Client-half plugin watches the Web terminal
 * for a touch long press and opens a selectable copy sheet with the current
 * terminal screen. This half exists so the bundle row has a Host activation;
 * it owns no Host resources.
 */

/** Activate the Host row; no Host resources are registered. */
export function apply() {}
