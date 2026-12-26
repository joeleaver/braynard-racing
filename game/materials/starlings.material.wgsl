material 3d;
render opaque, cull none, displace 60.0;
// Thousands of starlings wheeling over the fields before sunset, all in one mesh, which systems/birds.ts carries about as
// one (facing −Z, at about `forward`): up out of one field, over, and down through the ground into the next. Each
// bird is four corners, two triangles; its number is uv.x + 64 × (the whole part of uv.y), and which corner it is, 0 to
// 3, is the rest of uv.y in quarters (nose, tail, left tip, right tip). Where a bird is comes from its number and the clock
// alone: its place in a ball, wheeled round, squeezed, folded and stirred by slow waves that pass through its neighbours
// too, which is what makes a flock of them. `frame.time` starts again every hour, so each wave goes round a whole number
// of times an hour, and nothing jumps as it does. It is each machine's own clock: players see the flock in the same place,
// swirling each in its own way. The mesh is made by workspace/birds/starlings.py.
param dark: color = (0.006, 0.005, 0.006, 1.0);
param span: f32 = 1.1 range(0.1, 3);           // wing tip to wing tip, in metres
param wide: f32 = 32.0 range(5, 32);           // how big the flock is: it reaches about twice this from its middle, in metres
param forward: f32 = 9.0 range(0, 30);         // how fast the flock as a whole goes, about: each bird heads that way too

/// Once round an hour, in radians a second.
const HOURLY: f32 = 0.0017453293;

/// Where bird `q` is at `seconds`, from the flock's middle.
fn starling(q: vec3<f32>, seconds: f32) -> vec3<f32> {
    let t = seconds * HOURLY;
    // A ball, thicker toward the middle.
    let up = q.y * 2.0 - 1.0;
    let turn = q.x * 6.2831853;
    let ring = sqrt(max(1.0 - up * up, 0.0));
    var p = vec3<f32>(ring * cos(turn), up, ring * sin(turn)) * pow(q.z, 0.55);
    // Wheeling: the middle goes round faster than the edge, and each height at its own rate, so it winds into sheets.
    let spin = t * 172.0 + 1.3 * sin(t * 74.0 + p.y * 2.2) + 0.9 * sin(t * 120.0 - length(p.xz) * 2.6);
    let c = cos(spin);
    let s = sin(spin);
    p = vec3<f32>(c * p.x - s * p.z, p.y, s * p.x + c * p.z);
    // Bunching up and drawing out.
    let long = 1.0 + 0.55 * sin(t * 132.0);
    let tall = 0.48 + 0.24 * sin(t * 178.0 + 1.7);
    p *= vec3<f32>(long, tall, 1.0 / (0.55 + 0.45 * long));
    // Folding over, and the smaller stirrings within it.
    p.y += 0.34 * sin(p.x * 2.1 - t * 315.0) + 0.16 * sin(p.z * 3.1 + t * 401.0);
    p += 0.20 * sin(p.yzx * 3.4 + t * vec3<f32>(350.0, 269.0, 304.0) + vec3<f32>(0.0, 2.1, 4.2));
    p += 0.07 * sin(p.zxy * 7.9 + t * vec3<f32>(516.0, 630.0, 458.0));
    // A little lower than it is wide: it reaches 37 m down at 32 wide, which data/birds.ts's `under` has to hide.
    return p * params.wide * vec3<f32>(1.0, 0.8, 1.0);
}

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    let row = floor(v.uv.y);
    let i = v.uv.x + 64.0 * row;
    let corner = floor((v.uv.y - row) * 4.0);
    let q = fract((i + 0.5) * vec3<f32>(0.8191725, 0.6710436, 0.5497005));
    let t = frame.time;
    let here = starling(q, t);
    let next = starling(q, t + 0.1);
    let after = starling(q, t + 0.2);
    let ahead = normalize(next - here - vec3<f32>(0.0, 0.0, 0.1 * params.forward + 1e-4));
    // It banks into its turn, and a wave of banking runs through the flock: the dark bands that cross a real one.
    let bend = (after - 2.0 * next + here) * 100.0;
    let level = normalize(cross(ahead, vec3<f32>(0.0, 1.0, 0.0)));
    let wave = 0.9 * sin((here.x + 0.6 * here.z) * 0.11 - t * HOURLY * 1260.0);
    let roll = clamp(dot(bend, level) * 0.10, -1.0, 1.0) + wave;
    let above = cross(level, ahead);
    let wing = level * cos(roll) - above * sin(roll);
    let top = cross(wing, ahead);
    let half = 0.5 * params.span;
    let beat = sin(6.2831853 * fract(t * round(3600.0 * (6.0 + 1.5 * q.x)) / 3600.0 + q.y * 7.0)) * smoothstep(-0.3, 0.3, sin(t * HOURLY * 1089.0 + q.z * 40.0));
    var p = ahead * half * select(-0.42, 0.48, corner < 0.5);
    if corner > 1.5 {
        p = wing * half * select(-1.0, 1.0, corner > 2.5) - ahead * half * 0.16 + top * half * 0.6 * beat;
    }
    out.position = here + p;
    out.normal = top;
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    out.base_color = params.dark;
    out.roughness = 1.0;
    out.occlusion = 0.25;                       // against the evening sky a bird is a dark shape
    out.metallic = 0.0;
    return out;
}
