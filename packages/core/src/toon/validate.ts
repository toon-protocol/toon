/**
 * Shared validation utilities for the TOON codec.
 */

/**
 * Validate that a value is a lowercase hex string of expected length.
 *
 * NIP-01 defines an event's id, pubkey and sig as lowercase hex, so an
 * uppercase spelling is not the same field value and is refused here
 * rather than routed or compared as a different identity downstream.
 *
 * @param value - The value to check
 * @param length - The expected string length (number of hex characters)
 * @returns True if value is a hex string of the expected length
 */
export function isValidHex(value: unknown, length: number): value is string {
  if (typeof value !== 'string') return false;
  if (value.length !== length) return false;
  return /^[0-9a-f]+$/.test(value);
}
