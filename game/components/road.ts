import { followedFields, roadAsBuilt } from "./road/as_built";
import { carriesOn, finer, lowsAlong, piece, roundStep, stretchesOf } from "../systems/curves";
import { buildFill } from "./road/fill";
import { REACH_EVERY, bedBottoms, clearSections, fitBanks, groundOf, pointFrames } from "./road/ground_fit";
import { buildJunction } from "./road/junction";
import { easeAt, leaning } from "./road/junction_table";
import { inLayers } from "./road/layers";
import { STOP_OUT, linesOn, marksOn, ruleFor, sideMarksOf } from "./road/markings";
import { BRIDGE, DECK_Y, EASE, EASE_LOFT, GRASS, JUNCTION_FIELDS, KERB, formationOf, isNatural, pick, profileName, profileOf } from "./road/profiles";
import { bedSection, cutSection, naturalSection, roadBanks, roadSection, section } from "./road/sections";
import { buildSlip } from "./road/slip";
import { turnLanes } from "./road/turn_lanes";
import { ABUTMENT, ABUT_BELOW, EASE_INTERVAL, FILL_DEPTH, FILL_RUN, piecesOf } from "./road/spans";

pw.defineComponent("road", {
  profile: pw.oneOf("two-lane", "back lane", "slip road", "freeway", { doc: "The road's cross-section and markings." }),
  span: pw.float(0, { unit: "m", range: [0, 2000], doc: "How long each span is aimed at; 0 takes the profile's. It ends at the curve point nearest that." }),
  ground: pw.object({ doc: "The ground object (the Height Map's group) whose road_fill lays the ground level between this road and the roads beside it." }),
  bridge_from: pw.float(0, { unit: "m", group: "Bridge", doc: "Where a bridge starts, in metres along the curve; 0 for no bridge." }),
  bridge_to: pw.float(0, { unit: "m", group: "Bridge", doc: "Where the bridge ends, in metres along the curve." }),
  interval: pw.float(2, { unit: "m", range: [0, 20], doc: "How far apart the Sweeps take their curve." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map). Where the ground stands above the road, the road clears it: a cutting with sides 1:1.5. None: no cutting." }),
  shoulders: pw.oneOf("natural", "stepped", { doc: "natural (Joe, 2026-11-22): a crowned deck, a tarmac edge strip, a small lip, a grass shoulder that rolls over and a gentle bank with a rounded toe, as the profile says. stepped: the first slice's 6 cm step down to a flat verge and a 1:1 bank." }),
  junction_1: pw.object({ group: "Junctions", doc: "A junction the road meets: it stops at the junction's mouth, and the junction builds the rest." }),
  junction_2: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
  junction_3: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
  junction_4: pw.object({ group: "Junctions", doc: "Another junction it meets." }),
}, {
  build(road, object) {
    if (!object.components.curve || !object.components.curve.points || object.components.curve.points.length < 2) return [];
    const p = profileOf(road.profile);
    const reach = groundOf(object);
    // The road's curve, eased onto the table of each junction it meets.
    const built = roadAsBuilt(object, { id: object.id, name: object.name, components: object.components }, road.terrain);
    const { m, path, bridge, mouths: tables } = built;
    // A closed road's dashes are a hair longer or shorter apart, so that they run on over the place where it meets itself.
    const loop = !!object.components.curve.closed, rep = roundStep(m.total, p.repeat, loop);
    if (bridge) bridge[1] = Math.min(m.total, bridge[1]);
    // Where the road meets its junctions: it leaves a gap within each one's mouth.
    const gaps = [];
    // Each mouth where traffic comes in, for the lines across the way in: where along the road the line
    // is, which way the traffic drives there (+1 toward larger d), and the junction's rule for this road.
    const mouths = [];
    for (const g of built.gaps) {
      const j = Object.values(object.refs).find((q) => q && q.id === g[3]);
      const rule = ruleFor(j, object.id);
      // A roundabout's splitter island reaches 4 m out onto the road, ending in a point (buildJunction).
      const round = pick(j.components.junction.kind, ["crossroads", "roundabout"]) === "roundabout";
      const nose = round ? Math.min(1.6, (p.deck + p.kerb) * 0.45) : 0;
      gaps.push([g[0], g[1]]);
      if (g[0] > 0.01) mouths.push({ at: g[0] - STOP_OUT, toward: 1, rule, nose, point: g[0] - 4 });
      if (g[1] < m.total - 0.01) mouths.push({ at: g[1] + STOP_OUT, toward: -1, rule, nose, point: g[1] + 4 });
    }
    const sideMarks = sideMarksOf(object, path, m.total);
    const cutting = !!(object.refs && object.refs.terrain);
    // Roads, take two: a formation kind over a Height Map builds a bed and a clearance instead of fitted banks.
    const form = reach ? formationOf(road) : null;
    let pieces = piecesOf(m, road.span > 0 ? road.span : p.span, rep, bridge, gaps).filter((q) => q.kind !== "gap");
    const natural = isNatural(road);
    // A natural road eases its crossfall to level over EASE metres before each junction mouth, so its
    // deck meets the junction's flat pad with no kink: those last metres are spans of their own whose
    // far end carries the level section.
    // A bridge's deck is level too, so a natural road eases to level where it meets one.
    const levelEnds = gaps.slice();
    // (Round a closed road, one that starts or ends where the road meets itself is met from the other side too.)
    const turns = loop ? [0, -m.total, m.total] : [0];
    if (bridge) for (const t of turns) levelEnds.push([bridge[0] + t, bridge[1] + t]);
    if (natural && levelEnds.length) {
      const eased = [];
      for (const q of pieces) {
        if (q.kind !== "road") { eased.push(q); continue; }
        let { d0, d1 } = q;
        const atStart = levelEnds.some((g) => Math.abs(g[1] - d0) < 0.01 && g[1] < m.total - 0.01);
        const atEnd = levelEnds.some((g) => Math.abs(g[0] - d1) < 0.01 && g[0] > 0.01);
        let first = null, lastPiece = null;
        if (atStart && d1 - d0 > EASE + 2) { first = { d0, d1: d0 + EASE, kind: "road", levelStart: true }; d0 += EASE; }
        if (atEnd && d1 - d0 > EASE + 2) { lastPiece = { d0: d1 - EASE, d1, kind: "road", levelEnd: true }; d1 -= EASE; }
        const mid = { d0, d1, kind: "road" };
        if (atStart && !first) mid.levelStart = true;
        if (atEnd && !lastPiece) mid.levelEnd = true;
        if (first) eased.push(first);
        eased.push(mid);
        if (lastPiece) eased.push(lastPiece);
      }
      pieces = eased;
    }
    const bridgeEnds = [];
    for (const pc of pieces) if (pc.kind === "bridge") for (const t of turns) bridgeEnds.push(pc.d0 + t, pc.d1 + t);
    // How deep the bank runs at a distance along the road: deep at a bridge's ends, easing back.
    const deepAt = (d) => {
      let near = Infinity;
      for (const b of bridgeEnds) near = Math.min(near, Math.abs(d - b));
      return near >= FILL_RUN ? 0 : p.natural.depth + (FILL_DEPTH - p.natural.depth) * (1 - near / FILL_RUN);
    };
    // Over a Height Map, each end of a bridge has its abutment tail's banks fitted to the ground under the
    // tail (level, as the road is there; FILL_DEPTH deep off the map): one section, so one depth whose toes
    // are buried at the tail's start, middle and end alike. The span meeting it takes at least those depths
    // at the joint, its joint section fitted with the tail's middle and end (fitStretch); the tail then takes
    // the span's, so the two meet in one section whose toes are buried all along the tail.
    const tails = [];
    if (reach && natural && !form) {
      for (const pc of pieces) {
        if (pc.kind !== "bridge") continue;
        const run = Math.min(ABUTMENT, pc.d1 - pc.d0);
        for (const [at, dir] of [[pc.d0, 1], [pc.d1, -1]]) {
          const on = [0.5, 1].map((f) => path.at(at + dir * f * run));
          const { deep, low } = fitBanks(reach, [path.at(at)], roadBanks(p, true, [true]), p.natural.depth, false, { offMap: () => FILL_DEPTH, with: () => on });
          tails.push({ at, on, deep: deep[0], low, section: null });
        }
      }
    }
    const tailAt = (d) => tails.find((t) => turns.some((turn) => Math.abs(t.at + turn - d) < 0.01));
    const count = pieces.length;
    // Each span's curve points (over a Height Map, at most REACH_EVERY metres apart); the joint between two
    // spans is one point, exactly.
    const spanPoints = [];
    let last = null, lastEnd = -1;
    for (const { d0, d1, kind } of pieces) {
      // Where a bed eases onto a junction it has a section at every ring.
      const easing = form && kind !== "bridge" && gaps.some((g) => Math.abs(d0 - g[1]) < 0.05 || Math.abs(d1 - g[0]) < 0.05);
      const points = reach && kind !== "bridge" ? finer(piece(m, d0, d1), easing ? EASE_INTERVAL : REACH_EVERY) : piece(m, d0, d1);
      if (last && Math.abs(d0 - lastEnd) < 0.01) points[0].position = last;
      last = points[points.length - 1].position;
      lastEnd = d1;
      spanPoints.push(points);
    }
    // The stretches of road between junctions and bridges, each of spans joined end to end. Round a closed road one runs
    // on through the place where the road meets itself, whose two ends are one point, exactly.
    const stretches = stretchesOf(pieces, m.total, loop, (q) => q.kind !== "bridge");
    if (count && carriesOn(pieces[count - 1], pieces[0], m.total, loop)) spanPoints[count - 1][spanPoints[count - 1].length - 1].position = spanPoints[0][0].position;
    // A stretch's spans as one line of points, a joint's once: the span before's last point, heading on as the next
    // one's first does. of[j][i] is the place in it of point i of the stretch's span j.
    const oneLine = (spans) => {
      const all = [], of = [];
      for (const k of spans) of.push(spanPoints[k].map((q, i) => {
        if (i === 0 && all.length) all[all.length - 1] = { ...all[all.length - 1], handle_out: q.handle_out };
        else all.push(q);
        return all.length - 1;
      }));
      return { all, of };
    };
    // Over a Height Map every point of an unbroken stretch of road (spans joined end to end, between
    // junctions and bridges) carries its own section, its banks reaching the ground: a point without one
    // would take the Sweep's shared outline (the first point's) rather than ease between its neighbours.
    // Each section is placed in its own point's frame, as the Sweep draws it there. The stretch is fitted
    // at once, so the two spans meeting at a joint carry the same banks there, over a bottom no higher than
    // either span's. Off the map a bank is as deep as it is with no Height Map (deepAt near a bridge).
    const fitStretch = ({ of: spans, ring }) => {
      const { all, of } = oneLine(spans), levels = all.map(() => false), along = [];
      for (const k of spans) {
        const pts = spanPoints[k], { d0, d1, levelStart, levelEnd } = pieces[k], idx = of[spans.indexOf(k)];
        let d = d0;
        pts.forEach((q, i) => {
          if (i > 0) d += Math.hypot(q.position[0] - pts[i - 1].position[0], q.position[2] - pts[i - 1].position[2]);
          if (natural && EASE_LOFT && ((i === 0 && levelStart) || (i === pts.length - 1 && levelEnd))) levels[idx[i]] = true;
          if (along.length === idx[i]) along.push(Math.min(d, d1));
        });
      }
      const t0 = tailAt(pieces[spans[0]].d0), t1 = tailAt(pieces[spans[spans.length - 1]].d1), end = all.length - 1;
      const { deep, lows } = fitBanks(reach, pointFrames(all), roadBanks(p, natural, levels), natural ? p.natural.depth : p.depth, false, {
        offMap: (i) => (natural ? Math.max(p.natural.depth, deepAt(along[i])) : p.depth),
        atLeast: (i, b) => (i === 0 && t0 ? t0.deep[b] : i === end && t1 ? t1.deep[b] : undefined),
        with: (i) => (i === 0 && t0 ? t0.on : i === end && t1 ? t1.on : null),
      });
      // Round a closed road with no gap the first section and the last are one place: both take the deeper banks.
      if (ring) deep[0] = deep[end] = deep[0].map((t, b) => Math.max(t, deep[end][b]));
      // Each section's bottom is the lowest under it and the sections beside it, so what one point of the road needs
      // changes nothing further along; the two spans at a joint share its section there, bottom and all.
      const bottoms = lowsAlong(lows, ring);
      of.forEach((idx, j) => {
        const pts = spanPoints[spans[j]], { levelStart, levelEnd } = pieces[spans[j]];
        idx.forEach((f, i) => {
          const lvl = natural && EASE_LOFT && ((i === 0 && levelStart) || (i === pts.length - 1 && levelEnd));
          pts[i].section = roadSection(p, natural, lvl, { left: deep[f][0], right: deep[f][1], bottom: bottoms[f] }).outline;
        });
      });
      // An abutment tail at either end takes that end's banks: at least its own (atLeast), and fitted with its toes
      // further along the tail (with), so they are buried there too.
      if (t0) t0.section = naturalSection(p, true, undefined, { left: deep[0][0], right: deep[0][1], bottom: Math.min(t0.low, bottoms[0]) });
      if (t1) t1.section = naturalSection(p, true, undefined, { left: deep[end][0], right: deep[end][1], bottom: Math.min(t1.low, bottoms[end]) });
    };
    if (reach && !form) {
      stretches.forEach(fitStretch);
      // A tail with no road meeting it (a bridge at the curve's end) keeps its own fit.
      for (const t of tails) if (!t.section) t.section = naturalSection(p, true, undefined, { left: t.deep[0], right: t.deep[1], bottom: t.low });
    }
    // How deep a bed goes at each point of each of its spans: fitted a stretch at a time, so spans that meet are as deep there.
    const bottoms = [];
    if (form) for (const { of: spans, ring } of stretches) {
      const { all, of } = oneLine(spans), lows = bedBottoms(reach, all, p, form, ring);
      spans.forEach((k, j) => { bottoms[k] = of[j].map((f) => lows[f]); });
    }
    const name = (k) => "span " + (k + 1);
    const out = [];
    let cuts = 0;
    // The cutting runs as one Sweep along each unbroken stretch of road (no joints between cuts,
    // whose meeting end faces built badly), broken only at junction gaps and bridges.
    const cutAlong = (spans) => {
      const run = [];
      for (const k of spans) {
        const strip = spanPoints[k].map((q) => ({ position: q.position, handle_in: q.handle_in, handle_out: q.handle_out }));
        if (run.length) run[run.length - 1].handle_out = strip.shift().handle_out;
        run.push(...strip);
      }
      if (run.length < 2) return;
      cuts++;
      if (form) clearSections(reach, run, p, form, tables).forEach((sec, i) => { run[i].section = sec; });
      out.push({
        name: "clear " + cuts,
        components: {
          world_shape: { shape: "Sweep", operation: "Subtract", outline: form ? run[0].section : cutSection(p, natural), follow: "Upright", rings: "Square", interval: road.interval },
          curve: { closed: false, points: run },
        },
      });
    };
    for (let k = 0; k < count; k++) {
      const { d0, d1, kind, levelStart, levelEnd } = pieces[k];
      const isBridge = kind === "bridge";
      const points = spanPoints[k];
      // The spans it joins; a closed road's last and its first are neighbours too, where both reach the place it meets itself.
      const joined = (a, b) => carriesOn(pieces[a], pieces[b], m.total, loop);
      const k0 = (k + count - 1) % count, k1 = (k + 1) % count, before = joined(k0, k) ? k0 : -1, after = joined(k, k1) ? k1 : -1;
      // Over a Height Map every point of a road span carries its own section already (fitStretch), of the
      // fitted shape, whose bands (and so faces) are numbered as its own.
      const bed = form && !isBridge, fitted = reach && !isBridge && !bed;
      const { outline, faces } = bed ? bedSection(p, form, false, bottoms[k][0]) : fitted ? roadSection(p, natural, false, { left: 0, right: 0, bottom: Infinity })
        : natural && !isBridge ? naturalSection(p, false) : section(p, isBridge);
      const deepSpan = natural && !isBridge && bridgeEnds.some((b) => b > d0 - FILL_RUN && b < d1 + FILL_RUN);
      if (bed) {
        // A point where the bed goes deeper or less deep than the shared outline does has a section of its own. So have its
        // ends before a junction or a bridge: the bed eases level there as the deck did.
        points.forEach((q, i) => {
          const lvl = EASE_LOFT && ((i === 0 && levelStart) || (i === points.length - 1 && levelEnd));
          if (lvl || bottoms[k][i] !== bottoms[k][0]) q.section = bedSection(p, form, !!lvl, bottoms[k][i]).outline;
        });
      } else if (!fitted && deepSpan) {
        // Every point carries its own section (a loft), by its distance along: the chord length from d0, and at the
        // last the span's own end, so that the span it meets there is as deep (chords fall short round a bend).
        let along = d0;
        points.forEach((q, i) => {
          if (i > 0) along += Math.hypot(q.position[0] - points[i - 1].position[0], q.position[2] - points[i - 1].position[2]);
          const lvl = EASE_LOFT && ((i === 0 && levelStart) || (i === points.length - 1 && levelEnd));
          q.section = naturalSection(p, lvl, deepAt(i === points.length - 1 ? d1 : Math.min(along, d1))).outline;
        });
      } else if (!fitted && EASE_LOFT && natural && !isBridge && (levelStart || levelEnd)) {
        const flatSec = naturalSection(p, true).outline;
        points[0].section = levelStart ? flatSec : outline;
        points[points.length - 1].section = levelEnd ? flatSec : outline;
      }
      // Near a junction it eases across onto the table: a bed at every point, anything else by its end's lean.
      if (!isBridge && tables.length) {
        const eased = pointFrames(points).map((f) => easeAt(tables, f));
        if (eased.some((q) => q.level > 0)) points.forEach((q, i) => {
          if (bed && !(q.section && eased[i].level === 0)) q.section = bedSection(p, form, eased[i].level, bottoms[k][i]).outline;
          q.section = leaning(q.section || outline, eased[i].lean);
        });
      }
      // Where the span stops at a junction's mouth its end is inside the pad: tarmac, so where the
      // deck melts into the pad no grass shows across the road. A bed's end reaches out past the pad to its
      // rim, and can stand a centimetre or two over the slab there: it is the shoulder's dirt, as tarmac
      // would paint the deck's lines on it.
      const atMouth = (d) => gaps.some((g) => Math.abs(g[0] - d) < 0.01 || Math.abs(g[1] - d) < 0.01);
      const mouthFace = (end) => { if (bed) faces[end] = KERB; else delete faces[end]; };
      if (!isBridge && atMouth(d0)) mouthFace("start");
      if (!isBridge && atMouth(d1)) mouthFace("end");
      // The shared outline is the profile's own, as with no Height Map; a fitted span's (whose every point
      // carries a section of the fitted shape) is its first point's.
      const shape = { shape: "Sweep", outline: fitted ? points[0].section : outline, follow: "Upright", rings: "Square", interval: road.interval, faces };
      let lines = isBridge ? null : marksOn(linesOn(mouths, d0, d1), sideMarks, d0, d1);
      // The deck counts its dashes and hatching from the road's start (road_deck's `phase`), so they run on
      // unbroken across a span that isn't a whole number of periods (the EASE metres before a junction), past a
      // junction and over a bridge.
      if (d0 > 0.0005) lines = Object.assign(lines || {}, { phase: Math.round(d0 * 1000) / 1000 });
      if (rep !== p.repeat) lines = Object.assign(lines || {}, { period: Math.round(rep * 1e5) / 1e5 });
      const a = points[0].position, b = points[points.length - 1].position;
      out.push({
        name: name(k),
        ...(isBridge ? { layer: "Structures" } : {}),
        components: {
          world_shape: shape,
          curve: { closed: false, points },
          material: { asset: p.material },
          ...(lines ? { material_values: lines } : {}),
          road_segment: {
            road: object.name, index: k + 1, kind: isBridge ? "bridge" : "road", profile: profileName(road.profile),
            start: Math.round(d0 * 1000) / 1000, length: Math.round((d1 - d0) * 1000) / 1000,
            previous: before >= 0 ? name(before) : "", next: after >= 0 ? name(after) : "",
            start_x: a[0], start_y: a[1], start_z: a[2], end_x: b[0], end_y: b[1], end_z: b[2],
          },
        },
      });
      if (isBridge && natural && !form) {
        // The embankment's ends at a bridge: the road's own section carried ABUTMENT metres in under the
        // bridge, sinking as it goes, so the bank slopes away forwards with no square end face.
        // Under the bridge's own width the tail starts a little below the deck: a top level with it tied
        // with the deck for the surface and showed through as grass; much lower, and the road's rounded end
        // left a groove at the joint. Beyond the parapets it carries the shoulder on.
        // Over a Height Map each tail has its own section (above); otherwise both are FILL_DEPTH deep.
        const secOf = (end) => (reach ? tailAt(end === "start" ? d0 : d1).section : naturalSection(p, true, FILL_DEPTH));
        const sink = p.natural.depth + 2;
        const w = p.deck + BRIDGE.parapet, below = DECK_Y - ABUT_BELOW;
        for (const [end, from, to] of [["start", d0, Math.min(d1, d0 + ABUTMENT)], ["end", Math.max(d0, d1 - ABUTMENT), d1]]) {
          const sec = secOf(end);
          const top = sec.outline.map(([a, b]) => [a, Math.abs(a) <= w ? Math.min(b, below) : b]);
          const sunk = top.map(([a, b]) => [a, Math.round((b - sink) * 1000) / 1000]);
          const pts = piece(m, from, to);
          pts[0].section = end === "start" ? top : sunk;
          pts[pts.length - 1].section = end === "start" ? sunk : top;
          const faces = Object.assign({}, sec.faces);
          delete faces[end === "start" ? "start" : "end"];          // the face against the road is inside it
          const tail = { shape: "Sweep", outline: top, follow: "Upright", rings: "Square", interval: 1, faces };
          out.push({ name: "abutment " + end, components: { world_shape: tail, curve: { closed: false, points: pts }, material: { asset: GRASS } } });
        }
      }
      // Each stretch's cutting comes after the last of its spans, or after the bridge that one runs onto.
      const cutsAfter = isBridge ? (before === k - 1 ? before : -1) : after === k + 1 && pieces[after].kind === "bridge" ? -1 : k;
      if (cutting) for (const s of stretches) if (Math.max(...s.of) === cutsAfter) cutAlong(s.of);
    }
    return inLayers(out.concat(turnLanes(object, road, built)));
  },
});

pw.defineComponent("road_fill", {
  reach: pw.float(12, { unit: "m", range: [1, 60], doc: "The widest gap between two roads' shoulders that is laid level." }),
  steep: pw.float(0.5, { range: [0.05, 2], doc: "The steepest the level ground may be across the gap (rise over run). Steeper pairs, one road well above the other, are left alone." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map): the laid ground's bottom stays under it." }),
}, {
  build(fill, object) {
    return inLayers(buildFill(fill, object));
  },
});

// One span of a road, as game code reads the road graph. Its object's Curve is the span itself.
pw.defineComponent("road_segment", {
  road: pw.text("", { doc: "The road object it belongs to." }),
  index: pw.int(1, { doc: "Which span it is, from the curve's start." }),
  kind: pw.oneOf("road", "bridge", { doc: "What it is." }),
  profile: pw.text("two-lane", { doc: "The road's profile." }),
  start: pw.float(0, { unit: "m", doc: "How far along the road it starts." }),
  length: pw.float(0, { unit: "m", doc: "How long it is along the road." }),
  previous: pw.text("", { group: "Neighbours", doc: "The span before it on its road; empty at the road's start." }),
  next: pw.text("", { group: "Neighbours", doc: "The span after it; empty at the road's end." }),
  start_x: pw.float(0, { group: "Ends" }), start_y: pw.float(0, { group: "Ends" }), start_z: pw.float(0, { group: "Ends" }),
  end_x: pw.float(0, { group: "Ends" }), end_y: pw.float(0, { group: "Ends" }), end_z: pw.float(0, { group: "Ends" }),
});

// Where two roads cross, as game code reads the road graph: left by a junction, standing at the
// crossing.
pw.defineComponent("road_crossing", {
  a: pw.text("", { doc: "The first road." }),
  b: pw.text("", { doc: "The second road." }),
  at_a: pw.float(0, { unit: "m", doc: "How far along the first road they cross." }),
  at_b: pw.float(0, { unit: "m", doc: "How far along the second road they cross." }),
});

pw.defineComponent("junction", {
  arm_1: pw.object({ group: "Arms", doc: "A road it joins. A road that runs through gives two arms; one that ends here gives one." }),
  arm_2: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_3: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_4: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_5: pw.object({ group: "Arms", doc: "Another road it joins." }),
  arm_6: pw.object({ group: "Arms", doc: "Another road it joins." }),
  a: pw.object({ group: "Arms", doc: "An older name for an arm; works as one." }),
  b: pw.object({ group: "Arms", doc: "An older name for an arm; works as one." }),
  control: pw.oneOf("priority", "stop", "all-way stop", "lights", "roundabout", { group: "Control", doc: "Who goes. priority: the priority road's arms run through and the rest give way; stop: the same, but the rest stop; all-way stop; lights; roundabout: everyone gives way to the ring." }),
  green: pw.float(18, { unit: "s", range: [4, 120], group: "Control", doc: "With lights: how long each phase is green." }),
  priority: pw.object({ group: "Control", doc: "The road with priority through the junction (both its arms), for priority and stop control. None: every arm gives way." }),
  priority_2: pw.object({ group: "Control", doc: "When the priority route turns here: the second road on it. Its arm and the priority road's arm are the pair that run through." }),
  approach_1: pw.object({ group: "Approaches", doc: "An approach object that sets one arm apart: its turn lanes (and later its own rule and crossing)." }),
  approach_2: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_3: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_4: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_5: pw.object({ group: "Approaches", doc: "Another approach." }),
  approach_6: pw.object({ group: "Approaches", doc: "Another approach." }),
  kind: pw.oneOf("crossroads", "roundabout", { group: "Shape", doc: "crossroads: one pad with a rounded corner between each two arms. roundabout: a ring round a raised island, a flared entry from each arm and a splitter island in each mouth." }),
  island: pw.float(8, { unit: "m", range: [2, 60], group: "Shape", doc: "A roundabout's island radius." }),
  ring: pw.float(8, { unit: "m", range: [4, 20], group: "Shape", doc: "A roundabout's carriageway width round the island." }),
  flare: pw.float(10, { unit: "m", range: [2, 40], group: "Shape", doc: "A roundabout's entry and exit radius, between each arm's edge and the ring." }),
  mouth: pw.float(12, { unit: "m", range: [3, 80], doc: "How far from the junction's centre its roads stop. A road reads this too, so name the junction on the road (junction_1…) as well as here." }),
  radius: pw.float(8, { unit: "m", range: [0, 50], doc: "The corners' radius. A corner too tight for it between two arms shrinks to fit." }),
  depth: pw.float(0.6, { unit: "m", range: [0.05, 5], doc: "How deep the pad goes below the deck." }),
  slope: pw.float(6, { unit: "%", range: [0, 15], doc: "The most the junction leans with the hill it stands on (0: always level). Its roads ease onto it from their own heights." }),
  run_in: pw.float(40, { unit: "m", range: [5, 200], doc: "How far out its roads start to ease onto it. Two junctions closer than both run-ins share the road between them." }),
  ground: pw.object({ doc: "The ground object its roads name as their `ground`: a road_fill there finds the junction by it." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map). The pad clears the ground above it, as the roads do." }),
}, {
  build(junction, object) {
    return inLayers(buildJunction(junction, object));
  },
});

// A place a junction's roads reach, as game code reads the road graph: on the junction's "node" child,
// at its centre. Each arm is a child "arm N" carrying a road_arm, standing at the middle of its stop line.
pw.defineComponent("road_node", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Names this junction apart from others of the same name: its roads' ids, sorted. Its arms and lamps carry it too." }),
  control: pw.text("priority", { doc: "priority, stop, all-way stop, lights or roundabout." }),
  arms: pw.int(0, { doc: "How many arms." }),
  mouth: pw.float(12, { unit: "m", doc: "How far from the centre the roads stop." }),
  // The signal plan, with lights: phases in turn, each giving green to some signal groups for a time,
  // then amber, then all red. Game code runs it from the race clock, so every player sees the same.
  phases: pw.int(0, { group: "Signals", doc: "How many phases; 0 without lights." }),
  phase_1: pw.text("", { group: "Signals", doc: "The signal groups green in phase 1, as \"1,3\"." }),
  phase_2: pw.text("", { group: "Signals" }),
  phase_3: pw.text("", { group: "Signals" }),
  phase_4: pw.text("", { group: "Signals" }),
  green: pw.float(18, { unit: "s", group: "Signals", doc: "How long each phase is green." }),
  amber: pw.float(3, { unit: "s", group: "Signals", doc: "Amber after each green." }),
  all_red: pw.float(2, { unit: "s", group: "Signals", doc: "All red between phases." }),
  clock: pw.float(0, { unit: "s", group: "Signals", doc: "Seconds the lights have run (systems/signals.ts). Game state, so a rewind or a joining player has it." }),
});

// One lamp of a junction's signal head, as game code finds it: it sets the lamp's brightness (through
// its material's values) from the junction's signal plan and the clock.
pw.defineComponent("signal_lamp", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Its junction's road_node key." }),
  arm: pw.int(1, { doc: "Which arm's head." }),
  group: pw.int(1, { doc: "The signal group it shows." }),
  colour: pw.oneOf("red", "amber", "green", { doc: "Which lamp." }),
});

// One arm of a junction, in order round its centre (index from 1), as game code and the sign plan read
// it. A through road gives two arms: dir "out" where the road runs on out of the junction, "in" where
// it comes into it.
pw.defineComponent("road_arm", {
  junction: pw.text("", { doc: "The junction object's name." }),
  key: pw.text("", { doc: "Its junction's road_node key." }),
  index: pw.int(1, { doc: "Which arm, in order round the centre (counter-clockwise seen from above, from -x)." }),
  road: pw.text("", { doc: "The road object's name." }),
  dir: pw.oneOf("in", "out", { doc: "out: going forward along the road leaves the junction here; in: it comes in." }),
  at: pw.float(0, { unit: "m", doc: "How far along the road its mouth is." }),
  heading: pw.float(0, { unit: "°", doc: "Its heading out of the junction, in the junction's space: 0 along +x, 90 along +z." }),
  half_width: pw.float(0, { unit: "m", doc: "From the road's middle to its deck's edge." }),
  profile: pw.text("two-lane", { doc: "The road's profile." }),
  rule: pw.oneOf("priority", "give way", "stop", "lights", { doc: "What traffic coming in on this arm does." }),
  signal_group: pw.int(0, { doc: "With lights, the group whose phase it follows (arms facing each other share one); 0 without." }),
  stop_at: pw.float(0, { unit: "m", doc: "How far from the centre the stop line is, along the arm." }),
  stop_l_x: pw.float(0, { group: "Stop line" }), stop_l_y: pw.float(0, { group: "Stop line" }), stop_l_z: pw.float(0, { group: "Stop line" }),
  stop_r_x: pw.float(0, { group: "Stop line" }), stop_r_y: pw.float(0, { group: "Stop line" }), stop_r_z: pw.float(0, { group: "Stop line" }),
});

// ---- Slip roads: on- and off-ramps -----------------------------------------------------------------
// A `slip` joins a ramp road to the side of a main road (Design, "Junctions, ramps and roundabouts":
// merges and diverges). It builds the taper: an extra lane that grows out of the main road's edge from
// nothing to the ramp's width over `taper` metres, runs on at full width for `parallel` metres, and
// meets the ramp there. It's one Sweep along the main road's own curve whose cross-section changes
// along it (each curve point carries its own section, Playweft #632), so it follows the main road's
// heights and bends, as it is built: eased onto a junction near by (road/as_built.ts), which the slip must name to see. An off-ramp widens going forward along the main road; an on-ramp narrows. The
// ramp road's own curve starts (off) or ends (on) at the "ramp mouth" the slip leaves as a child, so
// it meets the full-width lane; the slip's road_link tells the road graph how they join.
pw.defineComponent("slip", {
  main: pw.object({ doc: "The road the slip joins." }),
  ramp: pw.object({ doc: "The ramp road. Its curve should start (off-ramp) or end (on-ramp) at the slip's ramp mouth." }),
  kind: pw.oneOf("off-ramp", "on-ramp", { doc: "off-ramp: the lane leaves the main road going forward along it; on-ramp: it joins it." }),
  side: pw.oneOf("right", "left", { doc: "Which side of the main road, facing along its curve." }),
  at: pw.float(0, { unit: "m", doc: "Where along the main road the slip starts: the taper's thin end for an off-ramp, the ramp mouth for an on-ramp." }),
  taper: pw.float(60, { unit: "m", range: [5, 300], doc: "How long the lane takes to grow from nothing to full width." }),
  parallel: pw.float(40, { unit: "m", range: [0, 300], doc: "How long it runs on at full width beside the main road." }),
  terrain: pw.object({ doc: "The ground's own shape (its Height Map): where the main road cuts the ground, the taper does too. The same one as the roads'." }),
  ...followedFields("A junction the main road or the ramp meets (their junction_1…): name each of them here, so the slip follows both roads as they are built."),
}, {
  build(slip, object) {
    return inLayers(buildSlip(slip, object));
  },
});

// Where a slip road joins a main road, as game code reads the road graph.
pw.defineComponent("road_link", {
  main: pw.text("", { doc: "The main road's name." }),
  ramp: pw.text("", { doc: "The ramp road's name." }),
  kind: pw.text("off-ramp", { doc: "off-ramp or on-ramp." }),
  side: pw.text("right", { doc: "Which side of the main road." }),
  main_from: pw.float(0, { unit: "m", doc: "Where along the main road the slip starts." }),
  main_to: pw.float(0, { unit: "m", doc: "Where along the main road it ends." }),
  mouth: pw.float(0, { unit: "m", doc: "Where along the main road the ramp meets the full-width lane." }),
});

// ---- Approaches: turn lanes ----------------------------------------------------------------------
// An `approach` sets one arm of a junction apart (Design, "Junction control, turn lanes and crossings").
// For now it adds turn lanes: the arm widens on the turning side over `taper` metres, then runs a full
// lane wide for `length` metres up to the mouth, both shortened where the next junction is too close for them. The
// road builds that lane (road/turn_lanes.ts), since only it sees all its junctions; the junction, naming the approach
// in approach_1…, widens its pad at that mouth so the lane runs on into it. Sides are as the traffic coming in sees
// them.
pw.defineComponent("approach", {
  junction: pw.object({ doc: "The junction this arm belongs to. Name this approach on the junction too (approach_1…)." }),
  road: pw.object({ doc: "The arm's road." }),
  dir: pw.oneOf("in", "out", { doc: "Which of the road's arms at the junction: in where going forward along the road enters it, out where it leaves." }),
  turn: pw.oneOf("none", "left", "right", "both", { doc: "Turn lanes: on the incoming traffic's left, right or both sides." }),
  length: pw.float(40, { unit: "m", range: [10, 200], doc: "How long the full-width turn lane runs before the mouth: at least the 10 m the road levels out over." }),
  taper: pw.float(20, { unit: "m", range: [5, 200], doc: "How long it takes to widen to full width." }),
}, {
  // It builds nothing itself: it says what would keep its road from laying the lanes.
  build(approach, object) {
    const { junction: j, road } = object.refs;
    if (j && road && road.components.road && !JUNCTION_FIELDS.some((f) => road.components.road[f] === j.id)) throw new Error("\"" + road.name + "\" doesn't name \"" + j.name + "\" as one of its junctions (junction_1…): name it there, so the road lays this turn lane.");
    return [];
  },
});
