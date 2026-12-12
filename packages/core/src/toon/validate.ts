/**
 * Shared validation utilities for the TOON codec.
 */

/**
 * Validate that a value is a valid hex string of expected length.
 *
 * @param value - The value to check
 * @param length - The expected string length (number of hex characters)
 * @returns True if value is a hex string of the expected length
 */
export function isValidHex(value: unknown, length: number): value is string {
  if (typeof value !== 'string') return false;
  if (value.length !== length) return false;
  return /^[0-9a-f]+$/i.test(value);
}

/**
 * Validate that a value is a Nostr event kind: an integer in the NIP-01
 * range 0..65535. A negative or over-range integer is not a kind any relay
 * or client will accept, so it must not pass event validation just because
 * it is an integer.
 *
 * @param value - The value to check
 * @returns True if value is an integer kind in 0..65535
 */
export function isValidKind(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= 65535
  );
}
