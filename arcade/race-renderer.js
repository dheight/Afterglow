'use strict';

window.AfterglowRaceRenderer = (() => {
  const semantic = new Set(['#d99870', '#58b6a9', '#f7e6cd', '#bf83e5', '#edba68', '#e66e84',
    '#e68491', '#d8778f', '#e384ad', '#f4b072', '#f6af85', '#a3abff', '#f39db7',
    '#f6d98d', '#b7de92', '#8fcef4', '#ec9389', '#e3a585', '#99b8d0']);
  // These values travel in vertex alpha. The surface shader restores opaque alpha.
  const surfaceCodes = { asphalt: .32, concrete: .41, glass: .50, water: .59, terrain: .68, timber: .77 };
  const paletteFragment = `
    float seam(vec2 p, float width) {
      vec2 edge = abs(fract(p + .5) - .5) / max(fwidth(p), vec2(.0002));
      return 1. - smoothstep(width, width + .8, min(edge.x, edge.y));
    }
    float materialNoise(vec2 p) {
      vec2 cell = floor(p);
      vec2 t = fract(p);
      t = t * t * (3. - 2. * t);
      float id = cell.x + 79. * cell.y;
      vec4 seeds = fract(sin(vec4(id, id + 1., id + 79., id + 80.) * .1031) * 43758.5453);
      return mix(mix(seeds.x, seeds.y, t.x), mix(seeds.z, seeds.w, t.x), t.y) - .5;
    }
    void mainImage(out vec4 color, vec2 uv) {
      float light = dot(C.rgb, vec3(.24, .64, .12));
      vec3 neutral = mix(gameGround.rgb, gameSurface.rgb, smoothstep(.02, .34, light));
      vec3 lit = mix(mix(gameSurface.rgb, gameTint.rgb, .4), gameAccent.rgb, smoothstep(.28, .74, light));
      vec3 themed = mix(neutral, lit, smoothstep(.21, .56, light));
      themed = mix(themed, gameInk.rgb, smoothstep(.76, 1.0, light) * .65);
      float surface = C.a;
      vec3 paint = surface > .96 ? gameAccent.rgb : mix(C.rgb, themed, surface < .28 ? .14 : .23);
      if (surface > .28 && surface < .82) {
        vec3 normal = normalize(cross(dFdx(P), dFdy(P)));
        if (normal.y < 0.) normal = -normal;
        vec2 plane = abs(normal.y) > .55 ? P.xz : vec2(abs(normal.x) > .55 ? P.z : P.x, P.y);
        float broad = sin(plane.x * .43 + sin(plane.y * .31)) * sin(plane.y * .54 - plane.x * .23);
        float footprint = max(fwidth(plane.x), fwidth(plane.y));
        float grain = 0.;
        if (surface < .455 || surface > .635) {
          grain = materialNoise(plane * 14.) * (1. - smoothstep(.025, .095, footprint));
        }
        if (surface < .365) {
          paint *= .83 + broad * .049 + grain * .085;
        } else if (surface < .455) {
          float joints = seam(plane / vec2(2.4, 1.8), .33);
          paint *= .98 + broad * .072 + grain * .055 - joints * .16;
        } else if (surface < .545) {
          vec3 eye = normalize(cameraPos - P);
          float grazing = pow(1. - abs(dot(normal, eye)), 3.);
          float bands = smoothstep(.24, .76, sin(plane.x * 1.8 + plane.y * .39));
          paint = mix(paint * (.70 + bands * .23), mix(gameSkyTint, vec3(.58, .72, .78), .52), .18 + grazing * .61);
          paint *= 1. - seam(plane / vec2(1.55, 2.45), .52) * .56;
        } else if (surface < .635) {
          float phase = P.x * .61 + P.z * .27 + gameSeconds * 1.3;
          float crossWave = P.x * .31 - P.z * .79 - gameSeconds * 1.8;
          float swellA = cos(P.x * .036 - P.z * .112 - gameSeconds * 3.1 + gameWavePhase) * gameSwell * .71;
          float swellB = cos(P.x * .093 + P.z * .06 - gameSeconds * 2.3) * gameSwell * .29;
          normal = normalize(vec3(-swellA * .036 - swellB * .093 + cos(phase) * .055,
            1., swellA * .112 - swellB * .06 + cos(crossWave) * .047));
          vec3 eye = normalize(cameraPos - P);
          float fresnel = pow(1. - clamp(dot(normal, eye), 0., 1.), 3.);
          vec3 reflected = reflect(-eye, normal);
          float glint = pow(max(0., dot(reflected, normalize(gameSun))), 32.);
          paint = mix(paint * (.91 + broad * .11), mix(gameSkyTint, vec3(.54, .72, .79), .54), .07 + fresnel * .56);
          paint += vec3(1., .87, .62) * (glint * .72);
        } else if (surface < .725) {
          paint *= 1.02 + broad * .17 + grain * .07;
          paint = mix(paint, paint * vec3(1.18, .93, .73), smoothstep(.12, .84, broad) * .46);
        } else {
          float boards = seam(vec2(plane.x / .29, plane.y / 3.1), .35);
          paint *= 1. + grain * .12 + broad * .09 - boards * .24;
        }
      }
      if (gameAtlas > 0. && C.a < .96) {
        vec3 paper = mix(vec3(.32, .40, .46), C.rgb, .72);
        paint = mix(paper, paint, .18);
        if (gameAtlas > 1.) {
          vec2 cell = P.xz / 20.;
          vec2 edge = abs(fract(cell + .5) - .5) / max(fwidth(cell), vec2(.001));
          float grid = 1. - smoothstep(.2, 1.1, min(edge.x, edge.y));
          vec3 slope = cross(dFdx(P), dFdy(P));
          float top = abs(slope.y) / max(.001, length(slope));
          float height = P.y / 5.;
          float heightWidth = fwidth(height);
          float contour = 1. - smoothstep(.2, 1.1, abs(fract(height + .5) - .5) / max(.001, heightWidth));
          float relief = contour * smoothstep(.005, .04, heightWidth) * smoothstep(.32, .94, top);
          paint = mix(paint, gameInk.rgb, (grid * top + relief) * .15);
        }
      }
      if (gameTorch > 0.) {
        vec3 delta = P - cameraPos;
        float beam = smoothstep(.89, .995, dot(normalize(delta), cameraDir));
        paint = mix(paint, vec3(.95, .88, .68), beam * max(0., 1. - length(delta) / 31.) * gameTorch * .58);
      }
      if (gameFireGlow > 0.) {
        vec3 delta = P - gameFirePosition;
        float glow = gameFireGlow * 1.0 / (1.0 + dot(delta, delta) * .12);
        paint = mix(paint, vec3(.97, .66, .42), glow);
      }
      color = vec4(paint / max(C.rgb, vec3(.004)), 1.0 / C.a);
    }`;

  function courseSky({ Color, vec3, makeCubeMap }, course, colors, rgb) {
    const water = course.water;
    const distance = course.angle + (water ? .52 : -.39);
    const altitude = water ? .15 : .21;
    const sun = vec3(Math.sin(distance) * Math.cos(altitude), Math.sin(altitude), -Math.cos(distance) * Math.cos(altitude));
    const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * Math.max(0, Math.min(1, t)));
    const daylight = water || course.daylight;
    const high = blend(rgb(colors.shade), daylight ? [.29, .48, .66] : [.07, .10, .23], daylight ? .78 : .53);
    const low = blend(rgb(colors.tint), daylight ? [.83, .85, .81] : [.4, .27, .46], daylight ? .74 : .49);
    const peak = blend(rgb(colors.ground), daylight ? [.40, .49, .55] : [.14, .15, .28], .62);
    const cloud = daylight ? [.88, .91, .87] : [.57, .42, .65];
    const highlight = water ? [1, .96, .76] : [1, .79, .62];
    const hash = (x, y) => {
      const n = Math.sin(x * 127.1 + y * 311.7 + course.variant * 19.1) * 43758.5453;
      return n - Math.floor(n);
    };
    const smooth = (a, b, value) => {
      const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
      return t * t * (3 - 2 * t);
    };
    return makeCubeMap(192, d => {
      const az = Math.atan2(d.x, -d.z);
      const horizon = .024 + .033 * Math.sin(az * 4 + course.variant) + .024 * Math.sin(az * 9 - .4) +
        .012 * Math.sin(az * 17 + course.variant * 2);
      let result = blend(low, high, Math.max(0, d.y) ** .52);
      if (d.y < horizon + .009) {
        const coverage = 1 - smooth(horizon - .008, horizon + .009, d.y);
        result = blend(result, peak, coverage * (.84 + Math.min(.12, Math.max(0, horizon - d.y) * .35)));
        return new Color(...result);
      }
      const layer = .44 + .31 * Math.sin(d.x * 12 + d.y * 18 + course.variant) +
        .22 * Math.sin(d.z * 27 - d.x * 11 + d.y * 8) + .14 * Math.sin(d.x * 42 + d.z * 56);
      const clouds = Math.max(0, (layer - (water ? .49 : .62))) * Math.exp(-(((d.y - .26) * (water ? 3.2 : 2.6)) ** 2));
      result = blend(result, cloud, clouds * (water ? 1.38 : .8));
      const towardSun = Math.max(0, d.dot(sun));
      result = blend(result, highlight, Math.max(smooth(.9972, .9986, towardSun) * .98, towardSun ** 90 * .56));
      if (!daylight && d.y > .29 && hash(Math.floor(az * 140), Math.floor(d.y * 145)) > .989) {
        result = blend(result, [.86, .91, 1], .48);
      }
      return new Color(...result);
    });
  }

  function create(canvas) {
    const engine = window.AfterglowLittleJS(canvas);
    const { initialize, Render3DPlugin, Mesh, Shader, Color, vec2, vec3, render3DRenderPass, render3DFreeGL } =
      engine;
    const gl = initialize();
    if (!gl) return null;

    const render = new Render3DPlugin();
    if (!render.program) {
      render3DFreeGL(render);
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return null;
    }
    render.shadows = false;
    render.frustumCulling = false;
    render.fogStart = 68;
    render.fogEnd = 405;
    render.fogDepth = true;
    render.camera.far = 410;
    render.sunColor = new Color(.17, .17, .17);

    const colorCache = new Map(), componentCache = new Map();
    function components(css) {
      if (!componentCache.has(css)) {
        const rgb = css.startsWith('#') ? [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16) / 255) :
          css.match(/[\d.]+/g).slice(0, 3).map(value => Number(value) / 255);
        componentCache.set(css, rgb);
      }
      return componentCache.get(css);
    }
    function fromCSS(css) {
      return new Color(...components(css));
    }
    function material(css, surface) {
      const key = surface ? css + '/' + surface : css;
      if (!colorCache.has(key)) {
        const rgb = components(css).map(value => Math.max(1 / 255, value));
        colorCache.set(key, new Color(...rgb, surfaceCodes[surface] ?? (css === '#8af1dc' ? 1 : semantic.has(css) ? .22 : .88)));
      }
      return colorCache.get(key);
    }
    const keys = { gameGround: 'ground', gameSurface: 'surface', gameTint: 'tint',
      gameAccent: 'accent', gameInk: 'ink' };
    const shader = new Shader(paletteFragment, '', {
      ...Object.fromEntries(Object.keys(keys).map(name => [name, new Color()])),
      gameTorch: 0,
      gameSeconds: 0,
      gameSwell: 0,
      gameWavePhase: 0,
      gameSkyTint: vec3(),
      gameSun: vec3(),
      gameAtlas: 0,
      gameFireGlow: 0,
      gameFirePosition: vec3(),
    });
    const particleShader = new Shader(`
      void mainImage(out vec4 color, vec2 uv) {
        float style = floor(uv.x * .5);
        vec2 p = vec2(uv.x - style * 2., uv.y) - .5;
        float radius = length(p);
        float alpha = 1. - smoothstep(.05, .49, radius);
        if (style > 2.5) {
          alpha = (1. - smoothstep(.06, .44, abs(p.x))) *
            smoothstep(-.49, -.13, p.y) * (1. - smoothstep(.21, .49, p.y));
        } else if (style > 1.5) {
          alpha = 1. - smoothstep(.023, .087, abs(radius - .32));
        } else if (style > .5) {
          float lobe = length(p - vec2(.065, -.055)) + sin(p.x * 19. + p.y * 9.) * .038;
          alpha = pow(1. - smoothstep(.06, .46, lobe), 1.6);
        }
        color = vec4(1., 1., 1., alpha);
      }`);
    const particleUVs = Object.fromEntries(['soft', 'dust', 'ring', 'streak'].map((style, index) =>
      [style, [vec2(index * 2, 0), vec2(index * 2 + 1, 0), vec2(index * 2, 1), vec2(index * 2 + 1, 1)]]));
    const projection = render.camera.getProjectionMatrix.bind(render.camera);
    render.camera.getProjectionMatrix = aspect => {
      const matrix = projection(aspect);
      matrix.m[9] -= .06667;
      return matrix;
    };
    const convert = p => vec3(p.x, p.y, -p.z);
    const makeNormal = p => p[1].subtract(p[0]).cross(p[2].subtract(p[0])).normalize();

    let cachedRoute, cachedColors, cachedSky, worldMesh, activeScene, activeState, activeColors, fogBase;
    render.onRenderOpaque = () => {
      render.shader = shader;
      render.lighting = true;
      render.drawMesh(worldMesh);
      activeScene.buildVehicles(activeState, (color, polygon, surface) => {
        const points = polygon.map(convert);
        const normal = makeNormal(points);
        const paint = Array.isArray(color) ? color.map(css => material(css, surface)) : material(color, surface);
        if (points.length <= 4) {
          // Keep the same diagonal as the static mesh's triangle fan.
          if (points.length === 4) {
            const strip = [points[1], points[2], points[0], points[3]];
            render.drawStrip(strip, normal, undefined, Array.isArray(paint) ? [paint[1], paint[2], paint[0], paint[3]] : paint);
          } else render.drawStrip(points, normal, undefined, paint);
          return;
        }
        for (let i = 1; i < points.length - 1; i++) {
          const triangle = Array.isArray(paint) ? [paint[0], paint[i], paint[i + 1]] : paint;
          render.drawStrip([points[0], points[i], points[i + 1]], normal, undefined, triangle);
        }
      });
    };
    render.onRenderTransparent = () => {
      if (!activeScene.buildEffects) return;
      render.shader = particleShader;
      render.lighting = false;
      activeScene.buildEffects(activeState, (color, alpha, quad, style = 'soft') => {
        const paint = color === 'accent' ? fromCSS(activeColors.accent) : fromCSS(color);
        paint.a = alpha;
        const points = quad.map(convert);
        render.drawStrip([points[0], points[1], points[3], points[2]], undefined, particleUVs[style], paint);
      });
    };

    function draw(scene, state, colors, preview) {
      const { route } = state;
      if (route !== cachedRoute) {
        worldMesh?.dispose();
        const points = [], indices = [], normals = [], paints = [];
        scene.buildWorld(route, (color, polygon, surface) => {
          const base = points.length;
          const vertices = polygon.map(convert);
          const normal = makeNormal(vertices);
          const paint = Array.isArray(color) ? color.map(css => material(css, surface)) : material(color, surface);
          vertices.forEach((p, index) => {
            points.push(p);
            normals.push(normal);
            paints.push(Array.isArray(paint) ? paint[index] : paint);
          });
          for (let i = 1; i < vertices.length - 1; i++) indices.push(base, base + i, base + i + 1);
        });
        worldMesh = new Mesh();
        worldMesh.doubleSided = true;
        worldMesh.addTriangles(points, indices, normals, undefined, paints);
        cachedRoute = route;
      }
      if (colors !== cachedColors) {
        for (const [uniform, key] of Object.entries(keys)) shader.setUniform(uniform, fromCSS(colors[key]));
        render.setSky(fromCSS(colors.shade), fromCSS(colors.tint), fromCSS(colors.ground));
        render.ambientColor = new Color(.86, .86, .86);
        render.ambientGroundColor = new Color(.78, .78, .78);
        fogBase = fromCSS(colors.tint);
        shader.setUniform('gameSkyTint', vec3(...components(colors.tint)));
        cachedColors = colors;
      }
      const sky = scene.sky?.(route, state);
      const skyKey = sky ? [sky.water, sky.daylight, sky.variant, colors.shade, colors.tint, colors.ground].join('|') : '';
      if (skyKey !== cachedSky) {
        render.skyBox?.dispose();
        render.skyBox = sky ? courseSky(engine, sky, colors, components) : undefined;
        cachedSky = skyKey;
      }
      const [r, g, b] = components(scene.atmosphere(route, state.car.s).haze);
      const light = scene.light?.(state);
      shader.setUniform('gameAtlas', preview ? preview.overview ? 2 : 1 : 0);
      shader.setUniform('gameTorch', light?.torch ?? 0);
      shader.setUniform('gameSeconds', state.time || 0);
      shader.setUniform('gameSwell', route.gates ? route.swell : 0);
      shader.setUniform('gameWavePhase', route.gates ? route.phase : 0);
      shader.setUniform('gameFireGlow', light?.fire?.strength ?? 0);
      if (light?.fire) shader.setUniform('gameFirePosition', convert(light.fire));
      render.fogColor = fogBase.scale(.86 + (r * .24 + g * .64 + b * .12) * .3 + (light?.weather ?? 0) * .24, 1);
      const ambient = light?.ambient ?? .86;
      const sun = light?.sun ?? .17;
      render.ambientColor = new Color(ambient, ambient, ambient);
      render.ambientGroundColor = new Color(ambient * .9, ambient * .9, ambient * .9);
      render.sunColor = new Color(sun, sun, sun);
      render.sunDirection = light ? vec3(Math.cos(light.azimuth), .77, Math.sin(light.azimuth)) : vec3(-.3, 1, .5);
      shader.setUniform('gameSun', render.sunDirection);
      render.fogStart = preview?.overview ? 380 : light?.fogStart ?? 68;
      render.fogEnd = preview?.overview ? 720 : light?.fogEnd ?? 405;
      activeScene = scene;
      activeState = state;
      activeColors = colors;
      const { camera, yaw, pitch, roll, zoom } = preview?.view ?? scene.view(state);
      render.camera.near = preview ? .7 : scene.nearClip ?? .7;
      render.camera.far = preview?.overview ? 760 : 410;
      render.camera.pos = convert(camera);
      render.camera.rotation = vec3(-pitch, -yaw, roll);
      render.camera.fov = 2 * Math.atan(1 / (1.61111 * zoom));
      render.updateMatrices(canvas.width / canvas.height);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clearColor(...components(colors.ground), 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
      render3DRenderPass(false);
    }

    return {
      draw,
      project({ x, y, z }) {
        const m = render.viewProjection.m;
        const w = m[3] * x + m[7] * y - m[11] * z + m[15];
        if (w <= .7) return;
        return [
          .5 + (m[0] * x + m[4] * y - m[8] * z + m[12]) / (2 * w),
          .5 - (m[1] * x + m[5] * y - m[9] * z + m[13]) / (2 * w),
        ];
      },
      dispose() {
        worldMesh?.dispose();
        render.skyBox?.dispose();
        render.sky?.dispose();
        shader.dispose();
        particleShader.dispose();
        render3DFreeGL(render);
        gl.getExtension('WEBGL_lose_context')?.loseContext();
      },
    };
  }

  return { create };
})();
