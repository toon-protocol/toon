import { encode } from '@toon-format/toon';
import type { NostrEvent } from 'nostr-tools/pure';
import { ToonError } from '../errors.js';
import { isValidHex } from './validate.js';

/**
 * Error thrown when TOON encoding fails.
 */
export class ToonEncodeError extends ToonError {
  constructor(message: string, cause?: Error) {
    super(message, 'TOON_ENCODE_ERROR', cause);
    this.name = 'ToonEncodeError';
  }
}


/**
 * Refuse an event the decoder would refuse. The type says NostrEvent, but a
 * JavaScript caller (or a cast) can hand over anything; encoding it anyway
 * only defers the failure to the peer, which drops the packet as undecodable
 * instead of the sender learning its event was malformed. The checks mirror
 * `validateNostrEvent` in decoder.ts, so anything this encoder emits, the
 * decoder accepts.
 */
function validateEventForEncode(event: NostrEvent): void {
  if (typeof event !== 'object' || event === null) {
    throw new ToonEncodeError('Event is not an object');
  }
  if (!isValidHex(event.id, 64)) {
    throw new ToonEncodeError('Invalid event id: must be a 64-character hex string');
  }
  if (!isValidHex(event.pubkey, 64)) {
    throw new ToonEncodeError('Invalid event pubkey: must be a 64-character hex string');
  }
  if (typeof event.kind !== 'number' || !Number.isInteger(event.kind)) {
    throw new ToonEncodeError('Invalid event kind: must be an integer');
  }
  if (typeof event.content !== 'string') {
    throw new ToonEncodeError('Invalid event content: must be a string');
  }
  if (!Array.isArray(event.tags)) {
    throw new ToonEncodeError('Invalid event tags: must be an array');
  }
  for (let i = 0; i < event.tags.length; i++) {
    const tag = event.tags[i];
    if (!Array.isArray(tag)) {
      throw new ToonEncodeError(`Invalid event tags[${i}]: must be an array`);
    }
    for (let j = 0; j < tag.length; j++) {
      if (typeof tag[j] !== 'string') {
        throw new ToonEncodeError(`Invalid event tags[${i}][${j}]: must be a string`);
      }
    }
  }
  if (typeof event.created_at !== 'number' || !Number.isInteger(event.created_at)) {
    throw new ToonEncodeError('Invalid event created_at: must be an integer');
  }
  if (!isValidHex(event.sig, 128)) {
    throw new ToonEncodeError('Invalid event sig: must be a 128-character hex string');
  }
}

/**
 * Encode a NostrEvent to TOON format as a Uint8Array.
 *
 * Used for embedding Nostr events in ILP packets where compact encoding
 * reduces bytes and cost.
 *
 * @param event - The NostrEvent to encode
 * @returns Uint8Array containing the TOON-encoded event
 * @throws ToonEncodeError if encoding fails
 */
export function encodeEventToToon(event: NostrEvent): Uint8Array {
  validateEventForEncode(event);
  try {
    const toonString = encode(event);
    return new TextEncoder().encode(toonString);
  } catch (error) {
    throw new ToonEncodeError(
      `Failed to encode event to TOON: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error : undefined
    );
  }
}

/**
 * Encode a NostrEvent to TOON format as a string.
 *
 * Used for embedding TOON-encoded events in outbound WebSocket messages
 * where the NIP-01 framing remains JSON but the event payload is TOON.
 *
 * @param event - The NostrEvent to encode
 * @returns TOON-encoded string representation of the event
 * @throws ToonEncodeError if encoding fails
 */
export function encodeEventToToonString(event: NostrEvent): string {
  validateEventForEncode(event);
  try {
    return encode(event);
  } catch (error) {
    throw new ToonEncodeError(
      `Failed to encode event to TOON: ${error instanceof Error ? error.message : String(error)}`,
      error instanceof Error ? error : undefined
    );
  }
}
