material 3d;
render cutout, cull none, displace 1.5;
// Blossom on a tree: cards that each carry a picture of several flowers and young leaves, the gaps cut out
// (workspace/vegetation/orchard/blossom.py makes the picture). The flowers are painted, not modelled, because
// detail levels drop small loose pieces: a card is a metre across and stays.
// Grass throws green light up into the crown, which turns pale petals olive. `under` is the petals' colour on the
// sides of the crown that face down and out, pink enough to come out as pink in that light.
param flowers: texture = white;
param light: color = (1.0, 1.0, 1.0, 1.0);
param under: color = (1.0, 0.34, 1.0, 1.0);
param bend: f32 = 0.03 range(0, 1);
param thin: f32 = 0.9 range(0, 1);             // how much light comes through a petal
param rough: f32 = 0.75 range(0, 1);

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    out.position += wind_sway(v, params.bend);
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let picture = sample(params.flowers, s.uv);
    // A card seen from its edge is only a sliver: left out.
    let flat = normalize(cross(dpdx(s.world), dpdy(s.world)));
    if picture.a < 0.5 || abs(dot(flat, s.view_dir)) < 0.16 { discard; }
    // The card's own side toward the sky, whichever face of it is seen.
    let up = smoothstep(-0.35, 0.75, s.normal.y);
    // Young leaves stay green: only what is pale takes the pink.
    let petal = smoothstep(0.02, 0.25, picture.b);
    let tint = mix(vec3<f32>(1.0), mix(params.under.rgb, params.light.rgb, up), petal);
    out.base_color = vec4<f32>(picture.rgb * tint, picture.a);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin;
    return out;
}
