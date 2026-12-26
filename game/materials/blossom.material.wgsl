material 3d;
render cutout, cull none, displace 1.5;
// Blossom on a tree: cards that each carry a picture of several flowers and young leaves, the gaps cut out
// (workspace/vegetation/orchard/blossom.py makes the picture). The flowers are painted, not modelled, because
// detail levels drop small loose pieces: a card is a metre across and stays.
// The light in a crown's shade is mostly thrown up by the grass: green, with hardly any blue in it. Petals of the
// true colour come out olive there, and petals only robbed of green come out brown. So a petal has two colours. What
// the sun and lamps light is `light` on the side toward the sky and `under` on the sides that face down and out.
// What the light all round lights is `shade_light` and `shade_under`, with the blue put back.
param flowers: texture = white;
param light: color = (1.0, 1.0, 1.0, 1.0);
param under: color = (1.0, 0.34, 1.0, 1.0);
param shade_light: vec3f = (1.15, 0.68, 0.95);
param shade_under: vec3f = (1.6, 0.34, 1.9);
param bend: f32 = 0.03 range(0, 1);
param thin: f32 = 0.9 range(0, 1);             // how much light comes through a petal
param rough: f32 = 0.75 range(0, 1);

// The petal's colour in the sun, kept from `surface` for `light`.
var<private> sunlit: vec3<f32>;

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
    sunlit = picture.rgb * mix(vec3<f32>(1.0), mix(params.under.rgb, params.light.rgb, up), petal);
    let shade = picture.rgb * mix(vec3<f32>(1.0), mix(params.shade_under, params.shade_light, up), petal);
    // Never more light given back than falls on it.
    out.base_color = vec4<f32>(min(shade, vec3<f32>(1.0)), picture.a);
    out.roughness = params.rough;
    out.metallic = 0.0;
    out.translucency = params.thin;
    return out;
}

// The sun and lamps meet the petal's sunlit colour; everything else, its colour in shade.
fn light(l: LightIn) -> LightOut {
    var lit = l;
    lit.base_color = sunlit;
    return pbr_light(lit);
}
