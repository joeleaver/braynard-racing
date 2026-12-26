material 3d;
render opaque, displace 1.5;
// The solid inside of a blossoming tree: its bark, and the smooth crown the flower cards stand on. The model has one
// small picture for both (workspace/vegetation/bake.py), so what is pink in it is crown. More flowers are painted on
// the crown, from the cards' own picture, so a gap between cards shows blossom further in and not a bare surface.
// Its colours in sun and in shade are worked out as blossom.material.wgsl does, and for the same reason: change them
// together.
param colours: texture = white clamp;
param flowers: texture = white;
param light: color = (1.0, 1.0, 1.0, 1.0);
param under: color = (1.0, 0.34, 1.0, 1.0);
param shade_light: vec3f = (1.15, 0.68, 0.95);
param shade_under: vec3f = (1.6, 0.34, 1.9);
param deep: f32 = 0.8 range(0, 1);             // how much darker the crown is than the flowers in front of it
param size: f32 = 2.0 range(0.5, 6);           // metres the flowers' picture covers
param bend: f32 = 0.03 range(0, 1);
param thin: f32 = 0.9 range(0, 1);             // how much light comes through the crown, as through a petal
param rough: f32 = 0.75 range(0, 1);

var<private> sunlit: vec3<f32>;

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    out.position += wind_sway(v, params.bend);
    return out;
}

// The flowers' picture laid on from three sides, `w` of each.
fn from_sides(p: vec3<f32>, w: vec3<f32>) -> vec4<f32> {
    return sample(params.flowers, p.zy) * w.x
        + sample(params.flowers, p.xz + vec2<f32>(0.37, 0.61)) * w.y
        + sample(params.flowers, p.xy + vec2<f32>(0.71, 0.23)) * w.z;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let own = sample(params.colours, s.uv).rgb;
    let crown = smoothstep(0.32, 0.4, own.b / max(own.r, 0.001));
    // The flowers from three sides, the side the face there faces most by far the strongest.
    let p = s.world / params.size;
    var w = pow(abs(normalize(cross(dpdx(s.world), dpdy(s.world)))), vec3<f32>(8.0));
    w /= w.x + w.y + w.z;
    // Twice over, the second to fill the first one's gaps.
    let front = from_sides(p, w);
    let back = from_sides(p + vec3<f32>(0.29, 0.21, 0.27), w);
    let flowers = mix(back, front, smoothstep(0.35, 0.65, front.a));
    let blossom = mix(own, flowers.rgb, smoothstep(0.35, 0.65, max(front.a, back.a))) * params.deep;
    let up = smoothstep(-0.35, 0.75, s.normal.y);
    let petal = smoothstep(0.02, 0.25, blossom.b);
    sunlit = mix(own, blossom * mix(vec3<f32>(1.0), mix(params.under.rgb, params.light.rgb, up), petal), crown);
    let shade = mix(own, blossom * mix(vec3<f32>(1.0), mix(params.shade_under, params.shade_light, up), petal), crown);
    out.base_color = vec4<f32>(min(shade, vec3<f32>(1.0)), 1.0);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin * crown;
    return out;
}

fn light(l: LightIn) -> LightOut {
    var lit = l;
    lit.base_color = sunlit;
    return pbr_light(lit);
}
