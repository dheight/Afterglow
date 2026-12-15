'use strict';

window.AfterglowRaceRenderer = (() => {
  const semantic = new Set(['#d99870', '#58b6a9', '#f7e6cd', '#bf83e5', '#edba68', '#e66e84',
    '#e68491', '#d8778f', '#e384ad', '#f4b072', '#f6af85', '#a3abff', '#f39db7',
    '#f6d98d', '#b7de92', '#8fcef4', '#ec9389', '#e3a585', '#99b8d0']);
  const paletteFragment = `
    void mainImage(out vec4 color, vec2 uv) {
      float light = dot(C.rgb, vec3(.24, .64, .12));
      vec3 neutral = mix(gameGround.rgb, gameSurface.rgb, smoothstep(.02, .34, light));
      vec3 lit = mix(mix(gameSurface.rgb, gameTint.rgb, .4), gameAccent.rgb, smoothstep(.28, .74, light));
      vec3 themed = mix(neutral, lit, smoothstep(.21, .56, light));
      themed = mix(themed, gameInk.rgb, smoothstep(.76, 1.0, light) * .65);
      vec3 paint = C.a > .96 ? gameAccent.rgb : mix(C.rgb, themed, C.a);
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

  function courseSky({ Color, vec3, makeCubeMap }, course, colors) {
    const water = course.water;
    const distance = course.angle + (water ? .52 : -.39);
    const altitude = water ? .15 : .21;
    const sun = vec3(Math.sin(distance) * Math.cos(altitude), Math.sin(altitude), -Math.cos(distance) * Math.cos(altitude));
    const blend = (a, b, t) => a.map((value, i) => value + (b[i] - value) * Math.max(0, Math.min(1, t)));
    const rgb = css => [1, 3, 5].map(i => parseInt(css.slice(i, i + 2), 16) / 255);
    const high = blend(rgb(colors.shade), water ? [.23, .51, .7] : [.07, .10, .23], water ? .66 : .53);
    const low = blend(rgb(colors.tint), water ? [.74, .85, .86] : [.4, .27, .46], water ? .61 : .49);
    const peak = blend(rgb(colors.ground), water ? [.25, .39, .49] : [.14, .15, .28], .62);
    const cloud = water ? [.88, .91, .87] : [.57, .42, .65];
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
      if (!water && d.y > .29 && hash(Math.floor(az * 140), Math.floor(d.y * 145)) > .989) {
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
    render.camera.near = .7;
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
    function material(css) {
      if (!colorCache.has(css)) {
        const rgb = components(css).map(value => Math.max(1 / 255, value));
        colorCache.set(css, new Color(...rgb, css === '#8af1dc' ? 1 : semantic.has(css) ? .22 : .88));
      }
      return colorCache.get(css);
    }
    const keys = { gameGround: 'ground', gameSurface: 'surface', gameTint: 'tint',
      gameAccent: 'accent', gameInk: 'ink' };
    const shader = new Shader(paletteFragment, '', {
      ...Object.fromEntries(Object.keys(keys).map(name => [name, new Color()])),
      gameTorch: 0,
      gameFireGlow: 0,
      gameFirePosition: vec3(),
    });
    const particleShader = new Shader(`
      void mainImage(out vec4 color, vec2 uv) {
        float radius = length(uv - vec2(.5));
        color = vec4(1., 1., 1., 1. - smoothstep(.08, .49, radius));
      }`);
    const particleUVs = [vec2(0, 0), vec2(1, 0), vec2(0, 1), vec2(1, 1)];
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
      activeScene.buildVehicles(activeState, (color, polygon) => {
        const points = polygon.map(convert);
        const normal = makeNormal(points);
        const paint = Array.isArray(color) ? color.map(material) : material(color);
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
      activeScene.buildEffects(activeState, (color, alpha, quad) => {
        const paint = color === 'accent' ? fromCSS(activeColors.accent) : fromCSS(color);
        paint.a = alpha;
        const points = quad.map(convert);
        render.drawStrip([points[0], points[1], points[3], points[2]], undefined, particleUVs, paint);
      });
    };

    function draw(scene, state, colors) {
      const { route } = state;
      if (route !== cachedRoute) {
        worldMesh?.dispose();
        const points = [], indices = [], normals = [], paints = [];
        scene.buildWorld(route, (color, polygon) => {
          const base = points.length;
          const vertices = polygon.map(convert);
          const normal = makeNormal(vertices), paint = material(color);
          for (const p of vertices) { points.push(p); normals.push(normal); paints.push(paint); }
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
        cachedColors = colors;
      }
      const sky = scene.sky?.(route);
      const skyKey = sky ? [sky.water, sky.variant, colors.shade, colors.tint, colors.ground].join('|') : '';
      if (skyKey !== cachedSky) {
        render.skyBox?.dispose();
        render.skyBox = sky ? courseSky(engine, sky, colors) : undefined;
        cachedSky = skyKey;
      }
      const [r, g, b] = components(scene.atmosphere(route, state.car.s).haze);
      const light = scene.light?.(state);
      shader.setUniform('gameTorch', light?.torch ?? 0);
      shader.setUniform('gameFireGlow', light?.fire?.strength ?? 0);
      if (light?.fire) shader.setUniform('gameFirePosition', convert(light.fire));
      render.fogColor = fogBase.scale(.86 + (r * .24 + g * .64 + b * .12) * .3 + (light?.weather ?? 0) * .24, 1);
      const ambient = light?.ambient ?? .86;
      const sun = light?.sun ?? .17;
      render.ambientColor = new Color(ambient, ambient, ambient);
      render.ambientGroundColor = new Color(ambient * .9, ambient * .9, ambient * .9);
      render.sunColor = new Color(sun, sun, sun);
      render.sunDirection = light ? vec3(Math.cos(light.azimuth), .77, Math.sin(light.azimuth)) : vec3(-.3, 1, .5);
      render.fogStart = light?.fogStart ?? 68;
      render.fogEnd = light?.fogEnd ?? 405;
      activeScene = scene;
      activeState = state;
      activeColors = colors;
      const { camera, yaw, pitch, roll, zoom } = scene.view(state);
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
