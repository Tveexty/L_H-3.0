// Android 9 / Chrome 66 WebView compatibility polyfills. Safe in modern browsers and Node.
(function () {
  var root = typeof globalThis !== "undefined" ? globalThis : typeof window !== "undefined" ? window : self;
  if (!root.globalThis) root.globalThis = root;
  function add(obj, name, fn) {
    if (obj && !obj[name]) {
      try {
        Object.defineProperty(obj, name, { value: fn, configurable: true, writable: true });
      } catch (e) {}
    }
  }
  add(Object, "hasOwn", function (obj, key) {
    return Object.prototype.hasOwnProperty.call(obj, key);
  });
  add(Object, "fromEntries", function (entries) {
    var result = {};
    for (var entry of entries) {
      Object.defineProperty(result, entry[0], {
        value: entry[1],
        configurable: true,
        writable: true,
        enumerable: true,
      });
    }
    return result;
  });
  [
    Array.prototype,
    String.prototype,
    typeof Uint8Array !== "undefined" ? Uint8Array.prototype : null,
    typeof Float32Array !== "undefined" ? Float32Array.prototype : null,
  ].forEach(function (proto) {
    add(proto, "at", function (i) {
      var at = Math.trunc(Number(i) || 0);
      return this[at < 0 ? this.length + at : at];
    });
  });
  add(Array.prototype, "flatMap", function (fn, selfArg) {
    return this.reduce(function (out, x, i, arr) {
      return out.concat(fn.call(selfArg, x, i, arr));
    }, []);
  });
  add(Array.prototype, "flat", function (depth) {
    var d = depth === undefined ? 1 : depth;
    if (d < 1) return Array.from(this);
    return this.flatMap(function (item) {
      return Array.isArray(item) ? item.flat(d - 1) : [item];
    });
  });
  add(String.prototype, "replaceAll", function (query, value) {
    if (query instanceof RegExp) return this.replace(query, value);
    var rx = new RegExp(String(query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g");
    return this.replace(rx, value);
  });
  add(String.prototype, "trimStart", function () {
    return this.replace(/^\s+/, "");
  });
  add(Promise, "allSettled", function (items) {
    return Promise.all(
      Array.from(items).map(function (p) {
        return Promise.resolve(p).then(
          function (value) {
            return { status: "fulfilled", value: value };
          },
          function (reason) {
            return { status: "rejected", reason: reason };
          },
        );
      }),
    );
  });
  if (typeof Element !== "undefined" && typeof DocumentFragment !== "undefined") {
    [Element.prototype, DocumentFragment.prototype].forEach(function (proto) {
      add(proto, "replaceChildren", function () {
        var frag = document.createDocumentFragment();
        for (var i = 0; i < arguments.length; i++) frag.append(arguments[i]);
        this.textContent = "";
        this.appendChild(frag);
      });
    });
  }
  if (typeof Blob !== "undefined" && typeof Response !== "undefined") {
    add(Blob.prototype, "arrayBuffer", function () {
      return new Response(this).arrayBuffer();
    });
    add(Blob.prototype, "text", function () {
      return new Response(this).text();
    });
  }
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    add(crypto, "randomUUID", function () {
      var a = crypto.getRandomValues(new Uint8Array(16));
      a[6] = (a[6] & 15) | 64;
      a[8] = (a[8] & 63) | 128;
      return Array.from(a, function (v, i) {
        return ([4, 6, 8, 10].indexOf(i) >= 0 ? "-" : "") + v.toString(16).padStart(2, "0");
      }).join("");
    });
  }
  add(root, "structuredClone", function copy(value, seen) {
    if (value === null || typeof value !== "object" || (typeof Blob !== "undefined" && value instanceof Blob))
      return value;
    if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) return value.slice();
    if (!(seen instanceof WeakMap)) seen = new WeakMap();
    if (seen.has(value)) return seen.get(value);
    var out = Array.isArray(value) ? [] : {};
    seen.set(value, out);
    Object.keys(value).forEach(function (key) {
      Object.defineProperty(out, key, {
        value: copy(value[key], seen),
        enumerable: true,
        configurable: true,
        writable: true,
      });
    });
    return out;
  });
  if (typeof window !== "undefined" && !window.ResizeObserver) {
    window.ResizeObserver = function (callback) {
      this.fire = function () {
        callback([]);
      };
    };
    window.ResizeObserver.prototype.observe = function () {
      window.addEventListener("resize", this.fire);
      requestAnimationFrame(this.fire);
    };
    window.ResizeObserver.prototype.disconnect = function () {
      window.removeEventListener("resize", this.fire);
    };
  }
  if (typeof CanvasRenderingContext2D !== "undefined") {
    add(CanvasRenderingContext2D.prototype, "roundRect", function (x, y, w, h, r) {
      var rr = Array.isArray(r) ? r[0] : r;
      var n = Math.min(Math.abs(w / 2), Math.abs(h / 2), Math.max(0, Number(rr) || 0));
      this.moveTo(x + n, y);
      this.arcTo(x + w, y, x + w, y + h, n);
      this.arcTo(x + w, y + h, x, y + h, n);
      this.arcTo(x, y + h, x, y, n);
      this.arcTo(x, y, x + w, y, n);
      this.closePath();
    });
  }
  if (typeof AbortSignal !== "undefined") {
    add(AbortSignal, "timeout", function (ms) {
      var ctrl = new AbortController();
      setTimeout(function () {
        ctrl.abort(new Error("Timeout"));
      }, ms);
      return ctrl.signal;
    });
  }
  if (typeof CSS !== "undefined" && CSS.supports && !CSS.supports("height", "100dvh") && typeof document !== "undefined") {
    document.documentElement.classList.add("lc-legacy");
  }
})();
