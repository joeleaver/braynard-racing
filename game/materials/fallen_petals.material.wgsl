material 3d;
render blend;
// Fallen petals under blossoming trees, painted on the ground: single petals, thickest along the middle of the layer
// and thinning to nothing at its sides. For a surface_layer on a curve down a row of trees. Painted, not scattered
// models, because small loose models vanish a few metres off. Petals smaller than a pixel ease into an even blush of
// the same strength, so a row keeps its colour far away and nothing sparkles.
param pale: color = (1.0, 0.68, 0.79, 1.0);
param pink: color = (0.92, 0.30, 0.48, 1.0);
param size: f32 = 0.16 range(0.03, 1);          // metres from one petal's place to the next
param amount: f32 = 0.7 range(0, 1);           // the share of places with a petal, at the thickest
param half_width: f32 = 2.8 range(0.3, 20);    // metres from the middle to where the last petals lie
param patchy: f32 = 0.6 range(0, 1);           // how much they gather in drifts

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

// The petal in one cell, if it has one. x: how much of it is here. y: how far along it, claw to rim. z: its own number.
fn petal(q: vec2<f32>, share: f32, soft: f32) -> vec3<f32> {
    let i = floor(q);
    let own = hash2(i + vec2<f32>(7.0, 53.0));
    let turn = 6.2832 * hash2(i + vec2<f32>(19.0, 3.0));
    let at = vec2<f32>(0.42) + 0.16 * vec2<f32>(hash2(i + vec2<f32>(11.0, 5.0)), hash2(i + vec2<f32>(47.0, 29.0)));
    let d = fract(q) - at;
    let along = (d.x * cos(turn) + d.y * sin(turn)) / 0.36;
    let across = (d.y * cos(turn) - d.x * sin(turn)) / 0.36;
    // Wide at the rim, narrow at the claw, with the small notch an apple petal has.
    let wide = 0.86 * (0.62 + 0.38 * along);
    let edge = length(vec2<f32>(along + 0.12 * exp(-across * across * 30.0) * step(0.0, along), across / wide)) - 1.0;
    let here = 1.0 - smoothstep(-soft, soft, edge);
    return vec3<f32>(here * step(hash2(i + vec2<f32>(3.0, 91.0)), share), along * 0.5 + 0.5, own);
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let p = s.world.xz;
    let q = p / params.size;
    let pixel = max(length(dpdx(q)), length(dpdy(q)));     // places under one pixel, the long way
    let off = abs(s.uv.y) / params.half_width + 0.35 * (vnoise(p * 0.55 + vec2<f32>(5.0, 9.0)) - 0.5);
    let drift = mix(1.0, smoothstep(0.25, 0.7, vnoise(p * 0.8 + vec2<f32>(31.0, 2.0))), params.patchy);
    let share = params.amount * (1.0 - smoothstep(0.25, 1.0, off)) * (0.25 + 0.75 * drift);
    let soft = clamp(pixel * 2.0, 0.05, 0.6);
    let turned = vec2<f32>(q.x * 0.8 - q.y * 0.6, q.x * 0.6 + q.y * 0.8);
    let a = petal(q, share, soft);
    let b = petal(turned + vec2<f32>(0.37, 0.71), share * 0.8, soft);
    let top = select(b, a, a.x > 0.5);
    let whole = max(a.x, b.x);
    // Far off: the share of the ground that petals cover, as one even tone.
    let far = smoothstep(0.3, 0.9, pixel);
    let cover = mix(whole, share * 0.5, far);
    let blush = mix(params.pink.rgb, params.pale.rgb, smoothstep(0.1, 0.75, top.y) * (0.65 + 0.35 * top.z));
    out.base_color = vec4<f32>(mix(blush, mix(params.pink.rgb, params.pale.rgb, 0.6), far), cover);
    out.roughness = 0.85;
    out.metallic = 0.0;
    return out;
}
