material 3d;
render add, displace 2.0;
// The soft glow round a lit lamp: a ball that only adds light, thickest through its middle, so it has no
// edge to see from any side, and it fades as the lamp turns away. It swells with distance, so a rival's lamps can be spotted far off in the dark.
param colour: color = (1.0, 0.68, 0.32, 1.0);
param on: f32 = 0.0 range(0, 1);
param glow: f32 = 0.35 range(0, 20);
param full: f32 = 22.0 range(1, 200);    // how far off, in metres, it starts to swell
param most: f32 = 3.0 range(1, 9);       // the most it swells, times its own size

// How much the lamp points at the camera: 1 straight at it, 0 side on or away. The lamp shines along its own -Z.
fn toward(v: Vertex) -> f32 {
    let x = to_object_direction(v, vec3<f32>(1.0, 0.0, 0.0)).z;
    let y = to_object_direction(v, vec3<f32>(0.0, 1.0, 0.0)).z;
    let z = to_object_direction(v, vec3<f32>(0.0, 0.0, 1.0)).z;
    let ahead = -normalize(vec3<f32>(x, y, z));
    let at = object_place(v);
    return clamp(world_to_screen(at).z - world_to_screen(at + ahead).z, 0.0, 1.0);
}

fn vertex(v: Vertex) -> Vertex {
    var out = v;
    let far = world_to_screen(object_place(v)).z;
    // Unlit or turned away it shrinks to nothing, and covers no pixels.
    out.position = v.position * clamp(far / params.full, 1.0, params.most) * step(0.001, params.on) * sqrt(toward(v));
    return out;
}

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    let through = clamp(dot(normalize(s.normal), -normalize(s.position)), 0.0, 1.0);
    out.base_color = vec4<f32>(0.0, 0.0, 0.0, 1.0);
    out.metallic = 1.0;
    out.roughness = 1.0;
    out.occlusion = 0.0;
    out.emission = params.colour.rgb * params.glow * params.on * pow(through, 6.0);
    return out;
}

// It is light and not a thing, so nothing shines on it: any light it took would draw the ball's own edge.
fn light(l: LightIn) -> LightOut {
    return LightOut(vec3<f32>(0.0), vec3<f32>(0.0));
}
