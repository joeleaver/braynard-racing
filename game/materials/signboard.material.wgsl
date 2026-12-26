material 3d;
render cutout;
// A billboard or a painted country sign, timbers and all, so every board of a shape draws in one batch whatever its
// picture. The model's v says what a surface is: 0 to 1 the picture, 2 to 3 the kit its frame is cut from
// (tools/billboards/kit.py), 4 to 5 the picture's back, bare wood cut to the picture's edge.
// At night the lamps along the foot light the picture. They are no real lights: the picture glows as if lit from below.
param sheet: texture = white clamp;     // many pictures, packed (tools/billboards)
param kit: texture = white;
param rect: vec4f = (0.0, 0.0, 1.0, 1.0);    // this board's picture on the sheet: left, top, width, height
param lamps: f32 = 0.0 range(0, 9);     // how many lamps stand along its foot; none leaves it dark at night
param fade: f32 = 0.0 range(0, 1);      // how sun-bleached the picture is
param glow: f32 = 0.62 range(0, 2);     // how bright the lamps make the picture
param shade: f32 = 0.24 range(0, 1);    // how much a picture facing away from the sun is lifted by day, so it still reads

fn surface(s: SurfaceIn) -> Surface {
    var out = standard(s);
    out.metallic = 0.0;
    out.roughness = 0.82;
    let part = floor(s.uv.y * 0.5 + 0.25);    // 0 the picture, 1 the kit, 2 the back
    let on_face = vec2f(s.uv.x, clamp(s.uv.y - part * 2.0, 0.0, 1.0));
    let picture = sample(params.sheet, params.rect.xy + on_face * params.rect.zw);
    // The kit runs on across; its bare timber also makes a board's back.
    let kit_v = select(s.uv.y - 2.0, fract(on_face.y * 3.0) * 0.22 + 0.014, part > 1.5);
    let kit = sample(params.kit, vec2f(s.uv.x, kit_v)).rgb;
    if (part != 1.0 && picture.a < 0.5) {
        discard;
    }
    if (part < 0.5) {
        let grey = dot(picture.rgb, vec3f(0.3, 0.6, 0.1));
        let seen = mix(picture.rgb, vec3f(grey) * 0.55 + vec3f(0.36, 0.34, 0.30), params.fade);
        out.base_color = vec4f(seen, 1.0);
        out.roughness = 0.6;
        out.emission = seen * params.shade * (1.0 - shared.sign_lamps);
        if (params.lamps > 0.5) {
            // A pool of light over each lamp, wide by the time it reaches the top.
            let across = (fract(on_face.x * params.lamps) - 0.5) * 2.0;
            let up = 1.0 - on_face.y;
            let pool = 1.0 - across * across * 0.55 * (1.0 - smoothstep(0.0, 0.7, up));
            out.emission += seen * vec3f(1.0, 0.93, 0.80) * shared.sign_lamps * params.glow * pool * mix(1.25, 0.6, up);
        }
    } else {
        out.base_color = vec4f(kit, 1.0);
        if (part < 1.5 && kit_v > 0.755 && kit_v < 0.87 && params.lamps > 0.5) {
            out.emission = kit * shared.sign_lamps * 5.0;
        }
    }
    return out;
}
