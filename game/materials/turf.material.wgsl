material 3d;
render opaque, displace 0.4;
// Turf: a tile of grass blades. Each blade starts in the colour of the ground it grows from and lightens to its
// tip, and with distance the whole field settles into the ground's own colour, so where the blades stop does not show.
// The model's texture coordinates say which blade a point is on (u) and how far up it (v): workspace/vegetation/turf.py.
param root: color = (0.115, 0.262, 0.04, 1.0);     // the ground's colour, at the blade's foot
param tip: color = (0.22, 0.335, 0.065, 1.0);
param dry: color = (0.42, 0.40, 0.11, 1.0);         // the odd dry blade
param dry_share: f32 = 0.03 range(0, 1);
param shade: f32 = 0.55 range(0, 1);                // how dark it is down between the blades
param bend: f32 = 1.0 range(0, 1);                  // how far the wind pushes it
param thin: f32 = 0.35 range(0, 1);                 // how much sun comes through a blade
param settle_from: f32 = 15.0 range(0, 500);        // metres off where it starts to settle into the ground's look
param settle_by: f32 = 80.0 range(1, 1000);         // and where it has

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    out.position += wind_sway(v, params.bend);
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let blade = fract(s.uv.x * 91.7);
    var top = mix(params.tip.rgb, params.dry.rgb, step(1.0 - params.dry_share, blade));
    top *= 0.88 + 0.24 * fract(blade * 7.3);
    let near = mix(params.root.rgb * mix(params.shade, 1.0, smoothstep(0.0, 0.5, s.uv.y)), top, s.uv.y * s.uv.y);
    let far = smoothstep(params.settle_from, params.settle_by, length(s.position));
    out.base_color = vec4<f32>(mix(near, params.root.rgb * 1.05, far), 1.0);
    out.normal = normalize(mix(out.normal, vec3<f32>(0.0, 1.0, 0.0), 0.35 + 0.65 * far));
    out.roughness = 0.95;
    out.metallic = 0.0;
    out.translucency = params.thin * (1.0 - far);
    return out;
}
