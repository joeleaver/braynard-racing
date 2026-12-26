material 3d;
// A lamp's glass on a kart: dull coloured glass until lit, then a bright middle (the bulb) and a warmer edge.
// systems/headlights.ts sets `on` for each lamp, 0 to 1.
param colour: color = (1.0, 0.72, 0.36, 1.0);
param on: f32 = 0.0 range(0, 1);
param glow: f32 = 7.0 range(0, 50);    // how bright a lit lamp shines
param heart: f32 = 0.45 range(0, 1);    // how white its middle goes: none for a red lamp
param bare: f32 = 0.0 range(0, 1);      // 1 for a lamp with no glass of its own, such as a watering can's rose: there only while lit

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    out.position = v.position * max(1.0 - params.bare, step(0.001, params.on));
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let facing = clamp(dot(normalize(s.normal), -normalize(s.position)), 0.0, 1.0);
    let hot = mix(params.colour.rgb, vec3<f32>(1.0), params.heart * pow(facing, 3.0) * params.on);
    out.base_color = vec4<f32>(params.colour.rgb * 0.25 + vec3<f32>(0.08), 1.0);
    out.roughness = 0.3;
    out.metallic = 0.0;
    out.emission = hot * params.on * params.glow * mix(0.35, 1.0, facing);
    return out;
}
