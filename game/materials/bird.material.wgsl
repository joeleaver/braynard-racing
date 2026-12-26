material 3d;
render opaque, displace 2.0;
// A bird, or a flock of them in one mesh, beating its wings. The whole part of a vertex's uv.x is its bird's number, from
// 0, and each bird is set in the mesh at its `slot`, worked out from that number; the mesh is made by
// workspace/birds/build.py, which works out the same one: change both together. systems/birds.ts carries the
// whole mesh across the sky. Each bird faces −Z in it, its wings out flat along X.
param colours: texture = white;               // it must repeat: a flock's birds are at whole numbers along uv.x
param rough: f32 = 0.85 range(0, 1);
param light: f32 = 0.0 range(0, 1);            // how much daylight comes through the wings
param apart: f32 = 0.0 range(0, 12);           // how far apart the flock's birds are, as built; 0 for one bird
param half_span: f32 = 2.4 range(0.2, 6);      // from the middle of a bird to its wing tip, in metres
param root: f32 = 0.3 range(0, 2);             // from its middle to where a wing begins
param level: f32 = 0.07 range(-1, 1);          // how high up the bird its wings are
param beat: f32 = 1.4 range(0.1, 6);           // wing beats a second
param sweep: f32 = 34.0 range(0, 70);          // how far a wing goes up and down from the middle, in degrees
param rest: f32 = 8.0 range(-30, 45);          // how far up the wings are held as it glides
param curl: f32 = 6.0 range(-30, 45);          // how much more the tips turn up than the shoulders
param lag: f32 = 1.1 range(0, 3);              // how far the tips are behind the shoulders in a beat, in radians
param glide_every: f32 = 9.0 range(1, 60);     // it beats for a while and glides for a while, once in this many seconds
param beats_for: f32 = 0.25 range(0, 1);       // and this share of it is beating
param drift: f32 = 0.0 range(0, 1.5);          // how far a flock's birds shift about their places, in metres

fn slot(i: f32) -> vec3<f32> {
    if i < 0.5 || params.apart == 0.0 { return vec3<f32>(0.0); }
    let left = i > 7.5 || fract(i * 0.5) > 0.25;
    let row = select(i - 3.0, floor((i + 1.0) * 0.5), i < 7.5);
    let by = fract(i * vec3<f32>(0.618034, 0.569840, 0.754878)) - 0.5;
    return params.apart * vec3<f32>(
        select(0.85, -1.0, left) * row * 0.8 + by.x * 0.35,
        by.y * 0.35,
        row + by.z * 0.5);
}

// How far up a wing is turned `u` of the way along it (0 the shoulder, 1 the tip), in radians.
fn lift(u: f32, turn: f32, power: f32) -> f32 {
    let held = params.rest * (1.0 - 0.6 * power) + params.curl * u;
    return radians(held + power * params.sweep * (0.6 + 0.55 * u) * sin(turn - params.lag * u));
}

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    let i = floor(v.uv.x);
    let home = slot(i);
    var p = v.position - home;
    // Each bird keeps its own time.
    let own = fract(vec3<f32>(i * 0.754878, i * 0.569840 + 0.3, i * 0.381966) + object_seed(v));
    let t = frame.time;
    let g = fract(t / (params.glide_every * (0.85 + 0.3 * own.x)) + own.y);
    let power = smoothstep(0.0, 0.07, g) * (1.0 - smoothstep(params.beats_for - 0.07, params.beats_for, g));
    // A quick stroke down and a slower one up.
    let phase = 6.2831853 * fract(t * params.beat * (0.92 + 0.16 * own.z) + own.x);
    let turn = phase + 0.4 * cos(phase);

    let along = abs(p.x) - params.root;
    if along > 0.0 {
        let side = sign(p.x);
        let u = along / max(params.half_span - params.root, 0.01);
        // The way out along the bent wing, by Simpson's rule: it bends, and keeps its length.
        let a = lift(0.0, turn, power);
        let b = lift(0.5 * u, turn, power);
        let c = lift(u, turn, power);
        let reach = along / 6.0 * vec2<f32>(cos(a) + 4.0 * cos(b) + cos(c), sin(a) + 4.0 * sin(b) + sin(c));
        let thick = p.y - params.level;
        p.x = side * (params.root + reach.x - thick * sin(c));
        p.y = params.level + reach.y + thick * cos(c);
        let n = v.normal;
        out.normal = vec3<f32>(n.x * cos(c) - side * n.y * sin(c), side * n.x * sin(c) + n.y * cos(c), n.z);
    }
    // The body rises as the wings push down.
    p.y -= 0.05 * params.half_span * power * sin(turn - 0.5);
    let shift = params.drift * sin(t * vec3<f32>(0.31, 0.43, 0.27) + own * 6.2831853);
    out.position = home + p + shift;
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    out.base_color = vec4<f32>(sample(params.colours, s.uv).rgb, 1.0);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.light;
    return out;
}
