material 3d;
// A river: teal water that deepens towards the middle, drifting ripples, and white foam lines that lap along both banks.
// For a surface laid along the river's own path, whose u is metres along it and v metres across from the middle, as a
// Sweep's faces have them. It cannot see how deep the bed is, so half_width says where the banks meet the water.
param deep: color = (0.012, 0.13, 0.19, 1.0);
param shallow: color = (0.06, 0.34, 0.36, 1.0);
param foam: color = (0.80, 0.90, 0.90, 1.0);
param half_width: f32 = 8.3 range(0.5, 200);    // metres from the river's middle to the waterline
param shelf: f32 = 3.0 range(0.1, 40);          // how far out from the bank the shallows go
param flow: f32 = 0.7 range(-10, 10);           // metres a second, along the path
param ripple: f32 = 0.5 range(0, 2);
param foam_share: f32 = 0.55 range(0, 1);       // how much of the bank's length has foam
param streaks: f32 = 0.2 range(0, 1);          // the odd foam line out in the stream

fn hash2(p: vec2<f32>) -> f32 {
    let q = fract(p * vec2<f32>(0.1031, 0.1030));
    let r = q + dot(q, q.yx + 33.33);
    return fract((r.x + r.y) * r.x);
}

fn vnoise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = hash2(i);
    let b = hash2(i + vec2<f32>(1.0, 0.0));
    let c = hash2(i + vec2<f32>(0.0, 1.0));
    let d = hash2(i + vec2<f32>(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

// The ripples' height: two sheets sliding at different speeds, stretched along the stream.
fn waves(p: vec2<f32>, t: f32) -> f32 {
    return vnoise(vec2<f32>(p.x * 0.7 - t * 0.7, p.y * 1.5)) * 0.6
        + vnoise(vec2<f32>(p.x * 1.9 - t * 1.6, p.y * 3.1 + t * 0.2)) * 0.3;
}

// A line at `at`, `width` metres to each side, soft enough not to sparkle far off.
fn line_at(x: f32, at: f32, width: f32) -> f32 {
    let soft = max(fwidth(x), 0.02);
    return 1.0 - smoothstep(width, width + soft, abs(x - at));
}

// Long thin foam streaks lying along the stream: at most one to a cell, tapering to nothing at both ends.
fn streak(at: vec2<f32>) -> f32 {
    let size = vec2<f32>(9.0, 1.5);
    // Each row starts somewhere else and wanders, so they never line up.
    let row = floor(at.y / size.y);
    let p = vec2<f32>(at.x + 9.0 * hash2(vec2<f32>(row, 31.0)), at.y);
    let cell = floor(p / size);
    let q = p - cell * size;
    let there = step(0.78, hash2(cell + vec2<f32>(3.0, 17.0)));
    let half_long = 1.4 + 2.4 * hash2(cell + vec2<f32>(9.0, 5.0));
    let along = (q.x - size.x * 0.5) / half_long;
    let middle = 0.4 + 0.7 * hash2(cell + vec2<f32>(21.0, 2.0)) + 0.12 * sin(q.x * 1.3 + 6.0 * hash2(cell)) + 0.04 * sin(q.x * 3.7);
    let wide = 0.05 * (1.0 - along * along);
    let soft = max(fwidth(p.y), 0.015);
    return there * step(abs(along), 1.0) * (1.0 - smoothstep(wide, wide + soft, abs(q.y - middle)));
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let t = frame.time * params.flow;
    let p = vec2<f32>(s.uv.x, s.uv.y);
    let away = length(s.position);
    let out_from_bank = params.half_width - abs(p.y);
    let wobble = (vnoise(vec2<f32>(p.x * 0.8 - t * 0.5, sign(p.y) * 7.0)) - 0.5) * 0.6
        + (vnoise(vec2<f32>(p.x * 2.6 - t * 0.9, sign(p.y) * 3.0)) - 0.5) * 0.2;
    let lap = 0.08 * sin(frame.time * 0.9 + p.x * 0.35);
    let d = out_from_bank + wobble + lap;

    // Cartoon steps of depth, their borders wandering.
    let depth = smoothstep(0.1, 1.0, out_from_bank / params.shelf + (vnoise(p * 0.35) - 0.5) * 0.5);
    var col = mix(params.shallow.rgb, params.deep.rgb, depth);
    let h = waves(p, t);
    col *= 0.86 + 0.34 * h;

    // Foam: one line on the waterline, a thinner broken one behind it, and long thin streaks midstream.
    let broken = smoothstep(1.0 - params.foam_share - 0.12, 1.0 - params.foam_share + 0.12, vnoise(vec2<f32>(p.x * 0.45 - t * 0.3, sign(p.y) * 11.0)));
    let near = max(line_at(d, 0.12, 0.13), line_at(d, 0.62, 0.05) * broken);
    let mid = streak(vec2<f32>(p.x - t * 1.3, p.y)) * params.streaks * (1.0 - smoothstep(40.0, 110.0, away));
    let white = clamp(near + mid, 0.0, 1.0);
    out.base_color = vec4<f32>(mix(col, params.foam.rgb, white), 1.0);
    out.roughness = mix(0.12, 0.8, white);
    out.metallic = 0.0;

    let e = 0.08;
    let slope = vec2<f32>(waves(p + vec2<f32>(e, 0.0), t) - h, waves(p + vec2<f32>(0.0, e), t) - h) / e;
    let calm = 1.0 - smoothstep(15.0, 90.0, away);
    out.normal = normalize(s.normal - vec3<f32>(slope.y, 0.0, slope.x) * params.ripple * 0.16 * calm);
    return out;
}
