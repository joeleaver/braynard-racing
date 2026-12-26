material 3d;
render blend;
// A road's worn edges: dirt that spreads unevenly, thins to dust and ends in loose grit, so nothing meets in a ruled
// line. For a surface_layer along the road's own curve, two ways:
//   outward 0: dirt drifted in over the tarmac's rim. The layer is as wide as the tarmac and clear in the middle; give
//              its material the tarmac's grip, as a tyre feels the road under it.
//   outward 1: the dirt strip itself, whole out to half_width and breaking up into the grass past it.
// The dirt's colours and pattern are ground.material.wgsl's, so it runs on from the dirt beside it without a seam.
param base: color = (0.263, 0.115, 0.042, 1.0);
param dark: color = (0.159, 0.069, 0.025, 1.0);
param light: color = (0.376, 0.184, 0.075, 1.0);
param stone: color = (0.36, 0.33, 0.29, 1.0);
param scale: f32 = 3.0 range(0.1, 64);          // metres across a large blotch of the dirt, as the dirt beside it has
param grain: f32 = 0.6 range(0, 1);
param half_width: f32 = 3.5 range(0.5, 40);     // metres from the road's middle to the tarmac's rim
param spread: f32 = 0.38 range(0, 3);           // how far in the solid dirt reaches where it reaches furthest
param dust: f32 = 0.7 range(0, 5);              // how much further the dust and grit go
param bump: f32 = 0.9 range(0, 2);
param outward: f32 = 0.0 range(0, 1);
param grit: f32 = 0.6 range(0, 1);              // how much loose grit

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

fn fbm(p: vec2<f32>) -> f32 {
    var sum = 0.0;
    var amp = 0.5;
    var q = p;
    for (var i = 0; i < 4; i++) {
        sum += vnoise(q) * amp;
        q = q * 2.03 + vec2<f32>(17.0, 31.0);
        amp *= 0.5;
    }
    return sum;
}

// Noise finer than the pixels it falls on shimmers as a kart drives by: it eases to its middle value first.
fn fine(p: vec2<f32>, per_metre: f32, pixel: f32) -> f32 {
    return mix(vnoise(p * per_metre), 0.5, smoothstep(0.35, 0.9, pixel * per_metre));
}

// Loose grit in cells `size` across: x is how much of a stone is here, y its own number.
fn stones(p: vec2<f32>, size: f32, share: f32) -> vec2<f32> {
    let q = p / size;
    let i = floor(q);
    let n = hash2(i + vec2<f32>(3.0, 91.0));
    let at = vec2<f32>(0.3) + 0.4 * vec2<f32>(hash2(i + vec2<f32>(11.0, 5.0)), hash2(i + vec2<f32>(47.0, 29.0)));
    let r = 0.14 + 0.16 * hash2(i + vec2<f32>(71.0, 13.0));
    let away = length(fract(q) - at);
    let soft = max(fwidth(q.x) + fwidth(q.y), 0.04);
    // Too small to see, they go: one cell in many lit from pixel to pixel would sparkle.
    let seen = 1.0 - smoothstep(0.35, 0.9, soft);
    return vec2<f32>((1.0 - smoothstep(r - soft, r + soft, away)) * step(n, share) * seen, hash2(i + vec2<f32>(7.0, 53.0)));
}

fn height(p: vec2<f32>, pixel: f32) -> f32 {
    return fbm(p / params.scale) + fine(p, 9.0, pixel) * params.grain * 0.5;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let p = s.world.xz;
    let pixel = max(length(dpdx(p)), length(dpdy(p)));   // metres of road under one pixel, the long way
    let inside = (params.half_width - abs(s.uv.y)) * (1.0 - 2.0 * params.outward);   // metres past the rim
    // The rim wanders at three sizes: long tongues, clumps, and crumbs.
    let tongue = smoothstep(0.3, 0.75, vnoise(p * 0.45 + vec2<f32>(5.0, 9.0)));
    let clump = vnoise(p * 2.3 + vec2<f32>(31.0, 2.0));
    let crumb = fine(p, 11.0, pixel);
    let reach = params.spread * (0.12 + 0.62 * tongue + 0.5 * (clump - 0.35)) + 0.10 * (crumb - 0.5) + 0.03;
    let solid = 1.0 - smoothstep(reach - 0.05, reach + 0.05, inside);
    let past = clamp((inside - reach) / max(params.dust, 0.01), 0.0, 1.0);
    let thin = (1.0 - past) * (1.0 - past);
    let film = thin * (0.25 + 0.45 * tongue) * smoothstep(0.25, 0.75, 0.6 * clump + 0.4 * crumb);
    let a = stones(p, 0.05, params.grit * thin * 0.6);
    let b = stones(p + vec2<f32>(0.37, 0.11), 0.11, params.grit * thin * 0.35);
    // None right at the rim: the dirt it runs on from has none, and they would stop there in a line.
    let bit = max(a.x, b.x) * smoothstep(0.02, 0.22, inside);

    let big = fbm(p / params.scale);
    var col = mix(params.dark.rgb, params.base.rgb, smoothstep(0.25, 0.55, big));
    col = mix(col, params.light.rgb, smoothstep(0.55, 0.85, big));
    col *= 1.0 + (fine(p, 9.0, pixel) - 0.5) * params.grain * 0.5;
    let own = select(a.y, b.y, b.x > a.x);
    col = mix(col, mix(params.stone.rgb, params.light.rgb, own) * (0.7 + 0.5 * own), bit);

    out.base_color = vec4<f32>(col, max(max(solid, film), bit));
    out.roughness = 0.95;
    out.metallic = 0.0;

    // The bump: the height's slope, tipping the normal on the faces that look up.
    let h = height(p, pixel);
    let e = 0.05;
    let dx = height(p + vec2<f32>(e, 0.0), pixel) - h;
    let dz = height(p + vec2<f32>(0.0, e), pixel) - h;
    let up = clamp(s.normal.y, 0.0, 1.0);
    let tilt = vec3<f32>(dx, 0.0, dz) / e * params.bump * 0.08 * up;
    out.normal = normalize(s.normal - tilt);
    return out;
}
