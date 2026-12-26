// Set a field only when it changes. A look costs less than half a write, and most of what the systems for seats and
// karts say is the same from tick to tick: an empty seat has nothing open, and a kart is on the ground.
export const put = (o, field, v) => {
  if (o.get(field) !== v) o.set(field, v);
};
