// Il minimo per usare WebGL 2 senza librerie.
export function makeGl(canvas) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  return {
    gl,
    /** Compila senza fermare la pagina: chi disegna guarda `ready`, e chi non aspetta si ferma lui al primo `use`. */
    program(vertex, fragment) {
      const it = gl.createProgram(), aside = gl.getExtension('KHR_parallel_shader_compile');
      const shaders = [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]].map(([type, source]) => {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, `#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2D;\n${source}`);
        gl.compileShader(shader);
        gl.attachShader(it, shader);
        return shader;
      });
      gl.linkProgram(it);
      let uniform = null, done = !aside;
      function finish() {
        if (!gl.getProgramParameter(it, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error([...shaders.map((s) => gl.getShaderInfoLog(s)), gl.getProgramInfoLog(it)].join('\n'));
        uniform = {};
        for (let i = 0; i < gl.getProgramParameter(it, gl.ACTIVE_UNIFORMS); i++) {
          const { name, type, size } = gl.getActiveUniform(it, i);
          uniform[name.replace('[0]', '')] = { at: gl.getUniformLocation(it, name), type, size };
        }
      }
      return {
        get ready() { return (done ||= gl.getProgramParameter(it, aside.COMPLETION_STATUS_KHR)); },
        use(values) {
          if (!uniform) finish();
          gl.useProgram(it);
          for (const name in values) {
            const u = uniform[name], v = values[name];
            if (!u) continue;
            if (u.type === gl.FLOAT) u.size > 1 ? gl.uniform1fv(u.at, v) : gl.uniform1f(u.at, v);
            else if (u.type === gl.FLOAT_VEC2) gl.uniform2fv(u.at, v);
            else if (u.type === gl.FLOAT_VEC3) gl.uniform3fv(u.at, v);
            else if (u.type === gl.FLOAT_VEC4) gl.uniform4fv(u.at, v);
            else if (u.type === gl.FLOAT_MAT4) gl.uniformMatrix4fv(u.at, false, v);
            else gl.uniform1i(u.at, v);
          }
        },
      };
    },
    texture({ width, height, inside, format, type, data = null, filter = gl.LINEAR, mips = false }) {
      const it = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, it);
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
      gl.texImage2D(gl.TEXTURE_2D, 0, inside, width, height, 0, format, type, data);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : filter);
      if (mips) gl.generateMipmap(gl.TEXTURE_2D);
      return it;
    },
    bind(unit, texture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, texture); },
    target(texture) {
      const it = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, it);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return it;
    },
    buffer(data) { const it = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, it); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return it; },
    attribute(at, size, stride, offset, each = 0) {
      gl.enableVertexAttribArray(at);
      gl.vertexAttribPointer(at, size, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(at, each);
    },
  };
}

export const SEGMENT = 12;
/** Un'istanza per ogni tratto dritto: x0 y0 h0 x1 y1 h1, passaggi 0 e 1, nella stagione 0 e 1, tempo, stagione. */
export function segments({ points, lines, outings }) {
  const n = lines.reduce((sum, line) => sum + line.count - 1, 0);
  const data = new Float32Array(n * SEGMENT);
  const long = outings.map((o) => o.lines.reduce((sum, l) => sum + l.count, 0)), gone = outings.map(() => 0);
  let at = 0;
  for (const line of lines) {
    const o = outings[line.outing];
    for (let i = line.first; i < line.first + line.count - 1; i++, at += SEGMENT) {
      const a = i * 5, b = a + 5;
      data[at] = points[a]; data[at + 1] = points[a + 1]; data[at + 2] = points[a + 2];
      data[at + 3] = points[b]; data[at + 4] = points[b + 1]; data[at + 5] = points[b + 2];
      data[at + 6] = points[a + 3]; data[at + 7] = points[b + 3]; data[at + 8] = points[a + 4]; data[at + 9] = points[b + 4];
      data[at + 10] = o.index + gone[o.index]++ / long[o.index];
      data[at + 11] = o.season;
    }
    gone[o.index]++;
  }
  return { data, count: n };
}
