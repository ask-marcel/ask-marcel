// The key of a Graph id for a file name: the lower-case hex of the UTF-8 bytes of its last 12 characters (all of a
// shorter id). Windows file names ignore the case, and two ids can differ only by case. A draft snapshot and the
// context file of a mail thread use this key.
export const idKey = (id: string): string => [...new TextEncoder().encode(id.slice(-12))].map((byte) => byte.toString(16).padStart(2, '0')).join('');
