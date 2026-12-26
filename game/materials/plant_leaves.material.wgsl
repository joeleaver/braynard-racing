material 3d;
render cutout, cull none, displace 1.5;
// The leaf cards of a tree or bush: a picture of leaves with the gaps cut out. How light each card is at
// its foot and at its tip rides in the whole part of its texture coordinates, eight steps each, put there
// when the model was made ready (workspace/vegetation/bake.py); `dark` and `light` are the two ends.
param leaves: texture = white;
param dark: color = (0.05, 0.07, 0.005, 1.0);
param light: color = (0.26, 0.37, 0.015, 1.0);
param bend: f32 = 0.04 range(0, 1);
param thin: f32 = 0.35 range(0, 1);            // how much light comes through a leaf
param rough: f32 = 0.7 range(0, 1);
param cut: f32 = 0.5 range(0.5, 1);           // how solid the picture must be to draw; the engine drops anything under 0.5 itself

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    out.position += wind_sway(v, params.bend);
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let ends = clamp(floor(s.uv), vec2<f32>(0.0), vec2<f32>(7.0)) / 7.0;
    let picture = sample(params.leaves, s.uv);
    let tone = mix(ends.x, ends.y, fract(s.uv.y));
    out.base_color = vec4<f32>(picture.rgb * mix(params.dark.rgb, params.light.rgb, tone), picture.a);
    if picture.a < params.cut { discard; }
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin;
    return out;
}
