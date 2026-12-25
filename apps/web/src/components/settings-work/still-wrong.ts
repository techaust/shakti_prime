/**
 * What a press of Save found wrong, as far as it still is: a message goes once its box is put
 * right, and nothing new is said before the next press.
 */
export function stillWrong<K, V>(said: ReadonlyMap<K, V>, now: ReadonlyMap<K, V>): Map<K, V> {
  return new Map([...said].filter(([box, problem]) => now.get(box) === problem));
}
