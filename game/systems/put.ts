// Set a field only when it changes. A look costs less than half a write, and most of what the systems for seats and
// karts say is the same from tick to tick: an empty seat has nothing open, and a kart is on the ground.
export const put = <F, V>(o: { get(field: NoInfer<F>): NoInfer<V> | null; set(field: NoInfer<F>, v: NoInfer<V>): void }, field: F, v: V): void => {
  if (o.get(field) !== v) o.set(field, v);
};
