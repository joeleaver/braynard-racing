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

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    let over = lying(v);
    if over != 0.0 {
        // Turned about its foot, along the kart's way, each a little to one side or the other.
        let side = (fract(object_seed(v) * 7.31) - 0.5) * 0.9;
        let w = params.hit_way;
        let way = to_object_direction(v, vec3<f32>(w.x * cos(side) - w.z * sin(side), 0.0, w.x * sin(side) + w.z * cos(side)));
        let axis = normalize(cross(vec3<f32>(0.0, 1.0, 0.0), way));
        let c = cos(over);
        let s = sin(over);
        out.position = v.position * c + cross(axis, v.position) * s + axis * dot(axis, v.position) * (1.0 - c);
        out.normal = v.normal * c + cross(axis, v.normal) * s + axis * dot(axis, v.normal) * (1.0 - c);
        // Leaves that stood out from the stem are pressed down with it. A clump is wide: its far side would go
        // under the ground.
        let pressed = clamp(over / radians(max(params.down, 1.0)), 0.0, 1.0);
        out.position.y = max(out.position.y * (1.0 - 0.6 * pressed), 0.02 + 0.05 * v.position.y);
    }
    out.position += wind_sway(v, params.bend) * cos(over);
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    out.base_color = vec4<f32>(sample(params.colours, s.uv).rgb * params.tint.rgb, 1.0);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin;
    return out;
}
