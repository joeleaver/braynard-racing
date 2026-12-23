// What a junction builds: its pad, bed, corners, islands, marks and signals (components/road.ts, `junction`).
// A helper, not a component file.
import { add, rd, scaled, within } from "../../systems/curves";
import { CLEAR_INSET, REACH_BURY, REACH_MAX, across, groundOf } from "./ground_fit";
import { dotXZ, flat, onPlane, outlineOf, roundaboutOutline, runOf, shoulderSweep } from "./junction_shape";
import { TABLE_CLIMB, heightOn, runInOf, tableOf } from "./junction_table";
import { STOP_OUT, TURNS, controlOf, padMarks } from "./markings";
import { DECK_Y, FORMATION, GRASS, KERB, LIP, PLAIN, VERGE_STEP, isNatural, mouthOf, pick, profileName, profileOf } from "./profiles";
import { CUT_BELOW, CUT_H, bedTop } from "./sections";

// Signal heads, grey-box: the poles and heads wear the parapet's grey; each lamp wears its colour's
// "Signal lamp" material (materials/signal_lamp.material.wgsl), whose `on` game code sets per lamp.
const SIGNAL_GREY = "01M7TXFYWMQTG4T8QK8K89JRY2";
const SIGNAL_LAMP = { red: "01M82DQB7H9V8EKH8RG6N0S2QW", amber: "01M82DQCSRSATFASKQZGCKGGNF", green: "01M82DQE41AMV0SNFC17TY9Z82" };

// How far a junction's cutting reaches along each arm, past the mouth.
const CUT_REACH = 3;
// A roundabout's islands stand this far above the deck, kerbed, and go this deep.
const ISLAND_UP = 0.15;
const ISLAND_DEPTH = 0.6;
// How far a junction's pad and slab run on past its mouths, so they always meet the roads: they are in one plane there,
// but a road bends off it further out.
const PAD_OVER = 0.01;

const APPROACH_FIELDS = ["approach_1", "approach_2", "approach_3", "approach_4", "approach_5", "approach_6"];
const ARM_FIELDS = ["arm_1", "arm_2", "arm_3", "arm_4", "arm_5", "arm_6", "a", "b"];
// A traffic light's pole stands at least this far off every road's edge, and is looked for this far from its own spot.
const POLE_OFF = 1, POLE_REACH = 90;
// The nearest place to `p` off the pad (its outline `ring`) and off every arm's road, looked for in widening circles;
// `p` itself where it's clear. A road's line counts in to the junction's middle, where the pad of a wide road meeting narrow
// ones is narrower than it: a pole there would stand in its outer lane's way.
function offRoads(p, ring, arms) {
  const onPad = (q) => ring.reduce((hit, a, i) => {
    const b = ring[(i + 1) % ring.length];
    return (a[2] > q[2]) !== (b[2] > q[2]) && q[0] < a[0] + (b[0] - a[0]) * (q[2] - a[2]) / (b[2] - a[2]) ? !hit : hit;
  }, false);
  const onArm = (q) => arms.some((arm) => {
    const x = q[0] - arm.p[0], z = q[2] - arm.p[2], out = x * arm.u[0] + z * arm.u[2], left = z * arm.u[0] - x * arm.u[2];
    return out >= -Math.hypot(arm.p[0], arm.p[2]) && left > -(arm.half + (arm.wBack || 0) + POLE_OFF) && left < arm.half + (arm.wFront || 0) + POLE_OFF;
  });
  const inside = (q) => onPad(q) || onArm(q);
  if (!inside(p)) return p;
  for (let r = 0.5; r <= POLE_REACH; r += 0.5) for (let k = 0; k < 16; k++) {
    const q = [p[0] + Math.cos(k * Math.PI / 8) * r, p[1], p[2] + Math.sin(k * Math.PI / 8) * r];
    if (!inside(q)) return q;
  }
  return p;
}
// The arms: every place a named road crosses the mouth circle. Each has its mouth's middle, its heading
// out of the junction, its half-width to the deck's edge, its verge and its grade going out, all in the
// junction's space.
function armsOf(junction, object, table) {
  const mouth = mouthOf(junction);
  const arms = [];
  const seen = {};
  for (const field of ARM_FIELDS) {
    const ref = object.refs && object.refs[field];
    if (!ref || seen[ref.id] || !ref.components.curve) continue;
    seen[ref.id] = true;
    const prof = profileOf(ref.components.road ? ref.components.road.profile : "two-lane");
    const path = pw.curve.path(ref.components.curve, ref.matrix);
    for (const [enter, leave] of within(path, [0, 0, 0], mouth)) {
      // A stretch inside the circle has a mouth at each end that's not the road's own end.
      for (const [d, out] of [[enter, false], [leave, true]]) {
        if ((d <= 0.01 && !out) || (d >= path.length - 0.01 && out)) continue;
        const f = path.at(d);
        const way = out ? f.along : scaled(f.along, -1);
        const u = flat(way);
        // Its roads ease onto the junction's own height: one left far above or below them is a mistake, said plainly.
        const off = f.position[1] - heightOn(table, f.position);
        if (Math.abs(off) > TABLE_CLIMB * runInOf(junction)) throw new Error("This junction stands " + Math.abs(off).toFixed(1) + " m " + (off > 0 ? "below" : "above") + " its road \"" + ref.name + "\": move it " + (off > 0 ? "up" : "down") + " to the road's height.");
        arms.push({
          natural: isNatural(ref.components.road),
          road: ref.name, id: ref.id, profile: profileName(ref.components.road ? ref.components.road.profile : "two-lane"), at: d, dir: out ? "out" : "in", u,
          p: [f.position[0], heightOn(table, f.position), f.position[2]], half: prof.deck + prof.kerb, verge: prof.verge,
          angle: Math.atan2(f.position[2], f.position[0]),
        });
      }
    }
  }
  arms.sort((x, y) => x.angle - y.angle);
  // Approaches with turn lanes widen their arm's mouth on the turning side. Traffic coming in drives
  // against the arm's heading, so its right is the arm's back edge and its left the front edge.
  for (const field of APPROACH_FIELDS) {
    const ref = object.refs && object.refs[field];
    const a = ref && ref.components.approach;
    if (!a) continue;
    const arm = arms.find((x) => x.id === a.road && x.dir === pick(a.dir, ["in", "out"]));
    if (!arm) continue;
    const turn = pick(a.turn, TURNS);
    const w = profileOf(arm.profile).deck;     // one lane, as wide as the profile's half-deck
    // A left-turn lane opens in the middle of the road (US style, Joe 2026-11-22): the road widens by half
    // a lane each side. A right-turn lane is added on the right edge.
    if (turn === "left" || turn === "both") { arm.wBack = (arm.wBack || 0) + w / 2; arm.wFront = (arm.wFront || 0) + w / 2; }
    if (turn === "right" || turn === "both") arm.wBack = (arm.wBack || 0) + w;
  }
  return arms;
}

function rulesOf(junction, object, arms) {
  const control = controlOf(junction);
  const pri = [object.refs && object.refs.priority, object.refs && object.refs.priority_2].filter(Boolean).map((r) => r.id);
  return arms.map((arm, i) => {
    if (control === "lights") {
      // Arms that face each other (headings within 30° of opposite) share a group.
      let group = i + 1;
      for (let k = 0; k < i; k++) {
        if (dotXZ(arms[k].u, arm.u) < -Math.cos(Math.PI / 6)) { group = k + 1; break; }
      }
      return { rule: "lights", group };
    }
    if (control === "all-way stop") return { rule: "stop", group: 0 };
    if (control === "roundabout") return { rule: "give way", group: 0 };
    const minor = control === "stop" ? "stop" : "give way";
    return { rule: pri.includes(arm.id) ? "priority" : minor, group: 0 };
  });
}

// A flat-topped raised island on the plane: an Extrude with kerb walls and a grass top.
function islandChild(name, outline2d, top, plane) {
  const ring = outline2d.map(([x, z]) => [x, 0, z]);
  const isl = onPlane(ring, top, plane.b, plane.c, ISLAND_DEPTH);
  const faces = { top: GRASS, bottom: GRASS };
  for (let w = 1; w <= isl.outline.length; w++) faces["wall " + w] = KERB;
  const shape = { shape: "Extrude", outline: isl.outline, faces };
  return { name, position: isl.position, rotation: isl.rotation, scale: [1, ISLAND_DEPTH, 1], components: { world_shape: shape, material: { asset: GRASS } } };
}

// The junction's children: the pad (tarmac on top, grass walls) out to each arm's mouth with a rounded
// corner between every two neighbouring arms, a verge ring round it a step lower, and its road_node.
// The pad is one flat piece on the junction's table (junction_table.ts), which its roads ease onto.
export function buildJunction(junction, object) {
  const reach = groundOf(object);
  const plane = tableOf(reach, null, junction, mouthOf(junction));
  const arms = armsOf(junction, object, plane);
  if (arms.length === 0) return [];
  // A road on a formation bed has its tarmac out over its edge (the bed's "edge" band, in the deck's
  // material) to the lip: the pad's mouth is that wide, so the road's tarmac doesn't stand out past the
  // pad's edge where they meet.
  // `lip` keeps that extra apart: stop lines, signals and the beds' widths still go from the deck's edge.
  if (reach) for (const arm of arms) if (arm.natural && FORMATION[arm.profile]) {
    arm.lip = profileOf(arm.profile).natural.edge;
    arm.half += arm.lip;
  }
  const deckHalf = (arm) => arm.half - (arm.lip || 0);
  const y = plane.y + DECK_Y;
  // The top's height anywhere.
  const H = (q) => heightOn(plane, q) + DECK_Y;
  const verge = arms.reduce((v, arm) => Math.max(v, arm.verge), 0);
  // Junction objects share names; their roads don't share ids.
  const key = [...new Set(arms.map((a) => a.id))].sort().join("+");
  const children = [{
    name: "node",
    position: [0, y, 0],
    components: { road_node: { junction: object.name, key, control: controlOf(junction), arms: arms.length, mouth: mouthOf(junction) } },
  }];
  const rules = rulesOf(junction, object, arms);
  // With lights: one phase per signal group, in order round the junction (at most four).
  if (controlOf(junction) === "lights") {
    const groups = [...new Set(rules.map((r) => r.group))].sort((a, b) => a - b).slice(0, 4);
    const node = children[0].components.road_node;
    node.phases = groups.length;
    groups.forEach((g, k) => { node["phase_" + (k + 1)] = String(g); });
    node.green = junction.green > 0 ? junction.green : 18;
    node.amber = 3;
    node.all_red = 2;
  }
  arms.forEach((arm, i) => {
    const left = [-arm.u[2], 0, arm.u[0]];
    const mid = add(arm.p, scaled(arm.u, STOP_OUT));
    const sy = H(mid);
    // Braynard drives on the right (Joe, 2026-11-22): traffic comes in against u, on its own right, which is
    // -left. `l` is the stop line's incoming edge, `r` its other end.
    const l = add(mid, scaled(left, -deckHalf(arm))), r = add(mid, scaled(left, deckHalf(arm)));
    const rd = (v) => Math.round(v * 1000) / 1000;
    children.push({
      name: "arm " + (i + 1),
      position: [rd(mid[0]), rd(sy), rd(mid[2])],
      components: {
        road_arm: {
          junction: object.name, key, index: i + 1, road: arm.road, dir: arm.dir, at: rd(arm.at),
          heading: Math.round(Math.atan2(arm.u[2], arm.u[0]) * 1800 / Math.PI) / 10,
          half_width: deckHalf(arm), profile: arm.profile, rule: rules[i].rule, signal_group: rules[i].group,
          stop_at: rd(mouthOf(junction) + STOP_OUT),
          stop_l_x: rd(l[0]), stop_l_y: rd(sy), stop_l_z: rd(l[2]), stop_r_x: rd(r[0]), stop_r_y: rd(sy), stop_r_z: rd(r[2]),
        },
        // The stop line across the way in, from the road's middle to its incoming edge (Braynard drives on
        // the right), as a curve: game code reads a curve in the world, so rivals find the line wherever the
        // junction stands.
        curve: { closed: false, points: [{ position: [0, 0, 0], handle_in: [0, 0, 0], handle_out: [0, 0, 0] }, { position: [rd(l[0] - mid[0]), 0, rd(l[2] - mid[2])], handle_in: [0, 0, 0], handle_out: [0, 0, 0] }] },
      },
    });
  });
  // The pad's outline, `widen` metres outside the decks and `reach` metres out along each arm.
  const round = pick(junction.kind, ["crossroads", "roundabout"]) === "roundabout";
  const outer = (junction.island > 0 ? junction.island : 8) + (junction.ring > 0 ? junction.ring : 8);
  const flareR = junction.flare > 0 ? junction.flare : 10;
  const shapeOf = (widen, reach) => round ? roundaboutOutline(arms, widen, outer, flareR, reach) : outlineOf(arms, widen, junction.radius, reach);
  if (controlOf(junction) === "lights") {
    // A grey-box signal head for each arm on the far side of the junction, US style (Joe, 2026-11-22: drive
    // on the right): straight across from the arm's mouth, on its traffic's right (traffic comes in
    // against the arm's heading u; its right is -[-u.z, 0, u.x]), a pole, a head and three lamps facing
    // the traffic. Where the roads meet at an angle that spot can be on another arm: the pole then stands at the
    // nearest place that is off every road. The art comes later through hifipushie, by these names.
    const pad = shapeOf(POLE_OFF, 0);
    arms.forEach((arm, i) => {
      const left = [-arm.u[2], 0, arm.u[0]];
      const across = Math.hypot(arm.p[0], arm.p[2]) + 2.0;
      const base = offRoads(add(scaled(arm.u, -across), scaled(left, -(deckHalf(arm) + 1.5))), pad, arms);
      const by = H(base);
      const rd = (v) => Math.round(v * 1000) / 1000;
      const yaw = Math.round(-Math.atan2(arm.u[2], arm.u[0]) * 1800 / Math.PI) / 10;
      const g = rules[i].group, nm = "arm " + (i + 1) + " lights";
      children.push({
        name: nm + " pole", layer: "Structures", position: [rd(base[0]), rd(by + 1.6), rd(base[2])], scale: [0.16, 3.2, 0.16],
        components: { world_shape: { shape: "Cylinder" }, material: { asset: SIGNAL_GREY } },
      });
      children.push({
        name: nm + " head", layer: "Structures", position: [rd(base[0]), rd(by + 3.0), rd(base[2])], rotation: [0, yaw, 0], scale: [0.3, 1.0, 0.36],
        components: { world_shape: { shape: "Box" }, material: { asset: SIGNAL_GREY } },
      });
      ["red", "amber", "green"].forEach((colour, k) => {
        const at = add(base, scaled(arm.u, 0.24));
        children.push({
          name: nm + " " + colour, position: [rd(at[0]), rd(by + 3.3 - k * 0.3), rd(at[2])], scale: [0.2, 0.2, 0.2],
          components: { mesh: { shape: "Sphere", cast_shadows: false }, material: { asset: SIGNAL_LAMP[colour] }, signal_lamp: { junction: object.name, key, arm: i + 1, group: g, colour } },
        });
      });
    });
  }
  if (arms.length < 2) return children;
  // Over a Height Map the pad (and a verge ring) runs down until its bottom is REACH_BURY under the ground
  // all round its edge and at its middle, so the ground meets its walls, never its underside. Each piece is
  // laid on its own plane y = top + b·x + c·z (onPlane), `depth` thick square to it: under a point of its top
  // its bottom stands depth/L lower (L = |(b, 1, c)|) and depth·(b, c)/L across, so the ground is read there,
  // each round where the last round's depth puts it, until the depth settles (the change shrinks by the
  // plane's slope times the ground's each round).
  const depthUnder = (ring, top, b, c) => {
    if (!reach) return junction.depth;
    const at = ring.concat([[0, 0, 0]]);
    const L = Math.hypot(b, 1, c);
    let depth = junction.depth;
    for (let round = 0; round < 4; round++) {
      const s = depth / L;
      let need = junction.depth;
      reach.at(at.map((q) => [q[0] + b * s, q[2] + c * s])).forEach((g, i) => {
        if (g) need = Math.max(need, L * (top + b * at[i][0] + c * at[i][2] - g.height + REACH_BURY));
      });
      need = Math.min(need, REACH_MAX);
      const moved = Math.abs(need - depth);
      depth = need;
      // On a level plane the bottom stands straight under the top whatever the depth: the next round would
      // read the same ground and answer the same.
      if (moved < 0.01 || (b === 0 && c === 0)) break;
    }
    return depth;
  };
  // A flat outline round the middle laid on the table, `drop` below the top: one Extrude, all grass but its top, which
  // takes `top` (a material and its values, from its onPlane; null leaves it grass all over).
  const laid = (ring, drop, name, top, walls = GRASS) => {
    const depth = depthUnder(ring, y - drop, plane.b, plane.c);
    const on = onPlane(ring, y - drop, plane.b, plane.c, depth);
    const faces = top ? { bottom: GRASS } : {};
    if (top) for (let w = 1; w <= on.outline.length; w++) faces["wall " + w] = walls;
    const shape = { shape: "Extrude", outline: on.outline, faces };
    const look = top ? top(on) : { material: { asset: GRASS } };
    return { name, position: on.position, rotation: on.rotation, scale: [1, depth, 1], components: Object.assign({ world_shape: shape }, look) };
  };
  // The pad: tarmac on top; its bottom is grass. Its walls are grass too, so where a round passes over
  // its edge it reads as a kerbed apron into the verge, except on formation beds, where the pad's edge
  // stands on the slab as the roads' edges stand on their beds: there its walls are the roads' lip.
  const padRing = shapeOf(0, PAD_OVER);
  const onBeds = arms.some((arm) => arm.natural && FORMATION[arm.profile]) && !!groundOf(object);
  children.push(laid(padRing, 0, "pad", (on) => ({ material: { asset: PLAIN }, material_values: padMarks(arms, rules, on, round, junction) }), onBeds ? KERB : GRASS));
  // The verge ring: the same outline widened by the verge, a step below the deck, all grass. Inside the
  // pad the pad's deck stands above it; beyond, it meets each road's verge at the same height, and it
  // melts into the ground below, as a road's banks do.
  const cutting = !!(object.refs && object.refs.terrain);
  // Roads, take two: where an arm's road lays a formation bed, the junction's ground is one flat Extrude under
  // the pad, the arms' merged outline out to each bed's own rim, at the rim's height level across (as the
  // beds end, level, at their mouths), melting into the ground as the beds do. It stands in for the
  // corner shoulders and the verge ring. Its top is the shoulders' dirt (the pad covers the middle); walls grass.
  const beds = reach ? arms.map((arm) => {
    const f = arm.natural ? FORMATION[arm.profile] : null;
    if (!f) return null;
    const r = bedTop(profileOf(arm.profile), f, true), [x, top] = r[r.length - 1];
    return { widen: x - deckHalf(arm), drop: DECK_Y - top };
  }) : [];
  const formed = beds.filter(Boolean).sort((a, b) => b.widen - a.widen)[0] || null;
  if (formed) {
    // An arm with no bed (a road built the old way) takes the widest bed's widening, as it did before.
    formed.arms = arms.map((arm, i) => Object.assign({}, arm, { half: deckHalf(arm) + (beds[i] ? beds[i].widen : formed.widen) }));
  }
  // The outline of those arms, its corners `w` outside the pad's.
  const ringOf = (wideArms, w, along) => round ? roundaboutOutline(wideArms, 0, outer + w, flareR - w, along) : outlineOf(wideArms, 0, junction.radius - w, along);
  if (cutting) {
    // The pad clears the ground above it out to the arms' shoulders, as the roads do.
    const reachOut = arms.reduce((v, arm) => {
      const pr = profileOf(arm.profile);
      return Math.max(v, arm.natural ? pr.natural.edge + LIP[0] + pr.natural.shoulder : pr.verge);
    }, 0);
    // It reaches CUT_REACH along each arm, well into the arm's own cutting, so no sliver of ground is
    // left standing between the two.
    // On the table, `under` the top.
    // On formation beds it is the slab's own outline, CLEAR_INSET inside its sides, and under the slab's top.
    const cutRing = formed
      ? ringOf(formed.arms.map((arm) => Object.assign({}, arm, { half: arm.half - CLEAR_INSET })), formed.widen - CLEAR_INSET, CUT_REACH)
      : shapeOf(reachOut, CUT_REACH);
    const under = CUT_BELOW + (formed ? formed.drop : 0);
    // The floor is what cuts at the rim, and on a slope an Extrude's bottom stands off to the side of its top
    // (it is square to its plane): the outline is moved back by that, so the floor lands on cutRing.
    const slant = Math.hypot(plane.b, 1, plane.c), back = CUT_H / slant;
    const topOfCut = cutRing.map((q) => [q[0] - plane.b * back, 0, q[2] - plane.c * back]);
    const cut = onPlane(topOfCut, y - under + CUT_H * slant, plane.b, plane.c, CUT_H);
    children.push({
      name: "clear",
      position: cut.position, rotation: cut.rotation, scale: [1, CUT_H, 1],
      components: { world_shape: { shape: "Extrude", operation: "Subtract", outline: cut.outline } },
    });
  }
  if (formed) {
    // The beds' shoulders' dirt out to the rims, as the beds' level ends are, on grass walls; its rim melts into
    // the ground as theirs do.
    children.push(laid(ringOf(formed.arms, formed.widen, PAD_OVER), formed.drop, "formation", () => ({ material: { asset: KERB } })));
  } else if (arms.some((arm) => arm.natural)) {
    // Natural shoulders: along each corner, from one arm's mouth round to the next, a Sweep of the
    // same rolled shoulder the arms have, starting at the pad's edge, so pad and road edges are one. It
    // starts as the one arm's shoulder and ends as the next's, so it meets each road's own at its mouth
    // (a corner between a back lane and a two-lane road is narrower at one end than the other), and it
    // melts into the ground as those roads do.
    padRing.corners.forEach((corner, i) => {
      const a = arms[corner.from], b = arms[(corner.from + 1) % arms.length];
      const run = runOf(corner, profileOf(a.profile).natural, profileOf(b.profile).natural);
      // A corner that meets in a point (two flares crossing) gets a shoulder each side of the point.
      const parts = run.split ? [run.slice(0, run.split + 1), run.slice(run.split)] : [run];
      parts.forEach((part, k) => {
        const sh = shoulderSweep(part, H, reach);
        if (!sh) return;
        children.push({ name: "shoulder " + (i + 1) + (parts.length > 1 ? "abc"[k] : ""), components: { world_shape: sh.shape, curve: sh.curve, material: { asset: PLAIN } } });
      });
    });
  } else if (verge > 0) {
    children.push(laid(shapeOf(verge, PAD_OVER), VERGE_STEP, "verge", null));
  }
  if (round) {
    // The island in the middle, and a splitter island in each arm's mouth along its centre line, from
    // just off the ring out onto the road: wide and round by the ring, narrowing to a point.
    const islandR = junction.island > 0 ? junction.island : 8;
    const disc = [];
    for (let k = 0; k < 32; k++) disc.push([Math.cos(k * Math.PI / 16) * islandR, Math.sin(k * Math.PI / 16) * islandR]);
    children.push(islandChild("island", disc, y + ISLAND_UP, plane));
    arms.forEach((arm, i) => {
      const left = [-arm.u[2], 0, arm.u[0]];
      const at = (d, across) => add(add(arm.p, scaled(arm.u, d - mouthOf(junction))), scaled(left, across));
      const w0 = Math.min(1.6, arm.half * 0.45), d0 = outer + 1.5, d1 = mouthOf(junction) + 4;
      if (d1 - d0 < 2 * w0 + 2) return;
      const c0 = d0 + w0, pts = [];
      for (let k = 0; k <= 8; k++) {                  // the round end by the ring, from one side to the other
        const a = Math.PI / 2 + Math.PI * (k / 8);
        pts.push(at(c0 + Math.cos(a) * w0, Math.sin(a) * w0));
      }
      pts.push(at(d1, -0.3), at(d1 + 0.3, 0), at(d1, 0.3));
      children.push(islandChild("splitter " + (i + 1), pts.map((q) => [q[0], q[2]]), y + ISLAND_UP, plane));
    });
  }
  return children;
}
