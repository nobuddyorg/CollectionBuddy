/** Sets each element of `target` to `valueAt(index)` and returns it: a typed array's mapped `from` runs the iterator protocol, several times slower in V8. */
export function fillEach<
  Target extends Uint8Array | Uint8ClampedArray | Float32Array,
>(target: Target, valueAt: (index: number) => number): Target {
  for (let index = 0; index < target.length; index += 1) {
    target[index] = valueAt(index);
  }
  return target;
}
