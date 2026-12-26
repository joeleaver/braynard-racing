material 3d;
render opaque, displace 3.0;
// The solid parts of a plant: bark, a crown's inner shell, grass blades, petals. Their colours come from
// the small picture made with the model (workspace/vegetation/bake.py). The plant sways in the scene's
// wind, and one of a Scatter's plants can be driven over: systems/lies_flat.ts gives it `hit_time`,
// `hit_from` and `hit_way`, it lies down along the kart's way, and it springs back up by itself.
param colours: texture = white clamp;
param tint: color = (1.0, 1.0, 1.0, 1.0);
param vary: f32 = 0.12 range(0, 0.5);          // how much lighter or darker one plant is than the next
param bend: f32 = 0.1 range(0, 1);             // how far wind pushes it: grass 0.6, a bush 0.1, a tree 0.04
param thin: f32 = 0.0 range(0, 1);             // how much light comes through: blades and petals 0.4, bark 0
param rough: f32 = 0.75 range(0, 1);
param hit_time: f32 = -1000.0;                 // when it was last driven over, on the game's clock
param hit_from: vec3f = (0.0, 0.0, 0.0);      // the kart's middle, when it was
param hit_way: vec3f = (0.0, 0.0, -1.0);      // the way the kart went
param reach: f32 = 1.5 range(0.5, 4);          // how far ahead of the kart's middle plants start to go over; the Lies Flat card's reach
param down: f32 = 82.0 range(0, 90);           // how far over it goes, in degrees
param stays: f32 = 2.0 range(0, 10);           // seconds it lies there, about: each plant its own. Longer than 2 needs UPRIGHT in systems/lies_flat_rules.ts longer too

param spread: f32 = 0.0 range(0, 4);           // above 0: the plant is a stand of several tufts, and only its part in a kart's lane goes over (the Lies Flat card's spread)
param wide: f32 = 1.3 range(0.2, 5);           // how wide that lane is; the Lies Flat card's width
// A stand's lanes (systems/lies_flat_stands.ts): when a kart was last on each and when the first one was; where that kart's middle was, x and z,
// and its way there, as a turn about +y from +z; and how much the lane turns, in radians a metre.
param lane1_time: f32 = -1000.0;
param lane1_began: f32 = -1000.0;
param lane1_line: vec3f = (0.0, 0.0, 0.0);
param lane1_bend: f32 = 0.0;
param lane2_time: f32 = -1000.0;
param lane2_began: f32 = -1000.0;
param lane2_line: vec3f = (0.0, 0.0, 0.0);
param lane2_bend: f32 = 0.0;
param lane3_time: f32 = -1000.0;
param lane3_began: f32 = -1000.0;
param lane3_line: vec3f = (0.0, 0.0, 0.0);
param lane3_bend: f32 = 0.0;
param lane4_time: f32 = -1000.0;
param lane4_began: f32 = -1000.0;
param lane4_line: vec3f = (0.0, 0.0, 0.0);
param lane4_bend: f32 = 0.0;

// How far over the plant is, in radians: down as the kart reaches it, flat for a moment, then up, a little past
// upright and back.
fn lying(v: Vertex) -> f32 {
    let since = shared.play_time - params.hit_time;
    let seed = object_seed(v);
    let rise = since - params.stays * (0.6 + 0.8 * seed);
    if since < 0.0 || rise > 2.5 { return 0.0; }
    // The same sums as systems/lies_flat_rules.ts, which must know how far over a plant is: change them together.
    // Ahead of the kart it is on its way down; beside and behind it, all the way.
    // Which plants are in its lane is the game's to say (systems/lies_flat.ts).
    let away = object_place(v) - params.hit_from;
    let ahead = max(dot(away, params.hit_way), 0.0);
    let pushed = (1.0 - smoothstep(0.5, 1.0, ahead / params.reach));
    let back = select(exp(-3.0 * rise) * cos(7.0 * rise), 1.0, rise < 0.0);
    return radians(params.down) * pushed * back;
}

// `v` turned about `root` to lie along the world's way `w`, turned aside by `side`, `over` radians from upright.
fn laid(v: Vertex, root: vec3<f32>, w: vec3<f32>, side: f32, over: f32) -> Vertex {
    var out = v;
    let way = to_object_direction(v, vec3<f32>(w.x * cos(side) - w.z * sin(side), 0.0, w.x * sin(side) + w.z * cos(side)));
    let axis = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), way));
    let c = cos(over);
    let s = sin(over);
    let p = v.position - root;
    out.position = root + p * c + cross(axis, p) * s + axis * dot(axis, p) * (1.0 - c);
    out.normal = v.normal * c + cross(axis, v.normal) * s + axis * dot(axis, v.normal) * (1.0 - c);
    // Leaves that stood out from the stem are pressed down with it. A clump is wide: its far side would go
    // under the ground.
    let pressed = clamp(over / radians(max(params.down, 1.0)), 0.0, 1.0);
    out.position.y = max(out.position.y * (1.0 - 0.6 * pressed), 0.02 + 0.05 * v.position.y);
    return out;
}

// One lane as a tuft of a stand meets it: how much the tuft is in it, 0 to 1, how far over that puts it, 0 to 1 (a
// little below 0 as it springs past upright), the lane's way there, and when a kart was last and first on it.
struct Lane { within: f32, over: f32, way: vec3<f32>, time: f32, began: f32 }

// The tuft that grows at `foot`, in one lane. The same sums as `tuftLying` in systems/lies_flat_stands.ts, and so are
// `decides` and the choice of way in `stand`: change them together.
fn in_lane(v: Vertex, foot: vec3<f32>, time: f32, began: f32, line: vec3<f32>, bend: f32) -> Lane {
    // The lane is part of a circle, or straight where `bend` is 0: how far the foot is to its side, and along it.
    let away = foot.xz - line.xy;
    let way = vec2<f32>(sin(line.z), cos(line.z));
    let f = dot(away, way);
    let a = away.x * way.y - away.y * way.x;
    let aside = (2.0 * a - bend * (f * f + a * a)) / (1.0 + length(vec2<f32>(bend * f, 1.0 - bend * a)));
    var on = f;
    if abs(bend) >= 0.001 { on = atan2(bend * f, 1.0 - bend * a) / bend; }
    let there = vec3<f32>(sin(line.z + bend * on), 0.0, cos(line.z + bend * on));
    let within = 1.0 - smoothstep(params.wide * 0.5 - 0.08, params.wide * 0.5 + 0.08, abs(aside));
    let since = shared.play_time - time;
    let rise = since - params.stays * (0.6 + 0.8 * object_seed(v));
    if since < 0.0 || rise > 2.5 { return Lane(within, 0.0, there, time, began); }
    let pushed = 1.0 - smoothstep(0.5, 1.0, max(on, 0.0) / params.reach);
    let over = pushed * within * select(exp(-3.0 * rise) * cos(7.0 * rise), 1.0, rise < 0.0);
    return Lane(within, over, there, time, began);
}

// Whether lane `k` decides the way of a tuft that is also in lane `n`: it came first, and wasn't upright yet when `n`
// came (`RISEN` in the rules: the longest stay, and a second to rise).
fn decides(first: Lane, then: Lane, k: i32, n: i32) -> bool {
    let earlier = first.began < then.began || (first.began == then.began && k < n);
    return k != n && earlier && first.time + params.stays * 1.4 + 1.0 > then.began;
}

// A stand: each of its tufts turns about its own foot, all of the tuft together. Where the foot is comes with the
// model, in the whole numbers of its texture coordinates: steps of 2 cm from the stand's middle, x and z. (The
// picture itself is read by what is left over: `surface`.)
fn stand(v: Vertex) -> Vertex {
    var out = v;
    let steps = floor(v.uv);
    let root = vec3<f32>(steps.x * 0.02, 0.0, steps.y * 0.02);
    var at_root = v;
    at_root.position = root;
    let foot = vertex_place(at_root);
    var most = 0.0;
    let last = max(max(params.lane1_time, params.lane2_time), max(params.lane3_time, params.lane4_time));
    // Most stands have had no kart in them for a while.
    if shared.play_time - last < params.stays * 1.4 + 2.5 {
        var lanes = array<Lane, 4>(
            in_lane(v, foot, params.lane1_time, params.lane1_began, params.lane1_line, params.lane1_bend),
            in_lane(v, foot, params.lane2_time, params.lane2_began, params.lane2_line, params.lane2_bend),
            in_lane(v, foot, params.lane3_time, params.lane3_began, params.lane3_line, params.lane3_bend),
            in_lane(v, foot, params.lane4_time, params.lane4_began, params.lane4_line, params.lane4_bend));
        // It is as far over as the lane that has it furthest, and lies the way of the one that came first, so that a
        // later one never turns it over.
        var n = 0;
        for (var k = 1; k < 4; k++) { if abs(lanes[k].over) > abs(lanes[n].over) { n = k; } }
        most = lanes[n].over;
        for (var hop = 1; hop < 4; hop++) {
            for (var k = 0; k < 4; k++) { if lanes[k].within > 0.1 && decides(lanes[k], lanes[n], k, n) { n = k; } }
        }
        let w = lanes[n].way;
        // Each tuft a little to one side or the other.
        let side = (fract(object_seed(v) * 7.31 + steps.x * 0.37 + steps.y * 0.73) - 0.5) * 0.9;
        out = laid(v, root, w, side, radians(params.down) * most);
    }
    out.position += wind_sway(v, params.bend) * cos(radians(params.down) * most);
    return out;
}

fn vertex(v: Vertex) -> Vertex {
    if params.spread > 0.0 { return stand(v); }
    var out = v;
    let over = lying(v);
    if over != 0.0 {
        // Along the kart's way, each a little to one side or the other.
        out = laid(v, vec3<f32>(0.0), params.hit_way, (fract(object_seed(v) * 7.31) - 0.5) * 0.9, over);
    }
    out.position += wind_sway(v, params.bend) * cos(over);
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    // The whole-number part of a stand's texture coordinates is where its tuft's foot is.
    let uv = select(s.uv, fract(s.uv), params.spread > 0.0);
    out.base_color = vec4<f32>(sample(params.colours, uv).rgb * params.tint.rgb, 1.0);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin;
    return out;
}
