/**
 * Zero-dependency HOCON parser tailored for Neuro SAN agent-network files.
 * Supports:
 * - `#` and `//` line comments (outside strings)
 * - Triple-quoted strings (`"""..."""`)
 * - Single/double quoted strings and unquoted keys
 * - Optional commas and trailing commas
 * - Key: value and key = value syntax
 * - Simple build-time `${var}` substitutions (fails loudly on unresolved refs)
 * - No executable code, no dynamic eval.
 */

export function parseHocon(source, variables = {}) {
  let i = 0;
  const len = source.length;

  function skipWsAndComments() {
    while (i < len) {
      const ch = source[i];
      if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n") {
        i++;
        continue;
      }
      if (ch === "#") {
        while (i < len && source[i] !== "\n") i++;
        continue;
      }
      if (ch === "/" && source[i + 1] === "/") {
        while (i < len && source[i] !== "\n") i++;
        continue;
      }
      break;
    }
  }

  function expect(char) {
    skipWsAndComments();
    if (source[i] !== char) {
      const snippet = source.slice(Math.max(0, i - 20), i + 20);
      throw new SyntaxError(`HOCON parse error: expected '${char}' at offset ${i} near ${JSON.stringify(snippet)}`);
    }
    i++;
  }

  function parseTripleString() {
    i += 3; // skip opening """
    const start = i;
    while (i < len) {
      if (source[i] === '"' && source[i + 1] === '"' && source[i + 2] === '"') {
        const raw = source.slice(start, i);
        i += 3;
        return resolveSubstitutions(raw.replace(/^\r?\n/, "").trimEnd(), variables);
      }
      i++;
    }
    throw new SyntaxError("HOCON parse error: unterminated triple-quoted string");
  }

  function parseQuotedString() {
    const quote = source[i++];
    let out = "";
    while (i < len) {
      const ch = source[i++];
      if (ch === "\\") {
        if (i >= len) throw new SyntaxError("HOCON parse error: trailing backslash in string");
        const esc = source[i++];
        if (esc === "n") out += "\n";
        else if (esc === "r") out += "\r";
        else if (esc === "t") out += "\t";
        else if (esc === '"') out += '"';
        else if (esc === "'") out += "'";
        else if (esc === "\\") out += "\\";
        else if (esc === "u") {
          const hex = source.slice(i, i + 4);
          if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
            throw new SyntaxError(`HOCON parse error: invalid unicode escape \\u${hex}`);
          }
          out += String.fromCharCode(parseInt(hex, 16));
          i += 4;
        } else {
          out += esc;
        }
      } else if (ch === quote) {
        return resolveSubstitutions(out, variables);
      } else {
        out += ch;
      }
    }
    throw new SyntaxError("HOCON parse error: unterminated string");
  }

  function parseKey() {
    skipWsAndComments();
    if (source[i] === '"') return parseQuotedString();
    const start = i;
    while (i < len && /[A-Za-z0-9_.\-$]/.test(source[i])) i++;
    if (i === start) {
      throw new SyntaxError(`HOCON parse error: expected key at offset ${i}`);
    }
    return source.slice(start, i);
  }

  function parseBareWordOrNumber() {
    const start = i;
    while (i < len && !/[\s,:\]{}=#]/.test(source[i])) {
      if (source[i] === "/" && source[i + 1] === "/") break;
      i++;
    }
    const token = source.slice(start, i);
    if (token === "true") return true;
    if (token === "false") return false;
    if (token === "null") return null;
    if (/^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/.test(token)) return Number(token);
    if (token.length === 0) {
      throw new SyntaxError(`HOCON parse error: unexpected token at offset ${i}`);
    }
    return resolveSubstitutions(token, variables);
  }

  function parseArray() {
    expect("[");
    const arr = [];
    while (true) {
      skipWsAndComments();
      if (source[i] === "]") {
        i++;
        return arr;
      }
      arr.push(parseValue());
      skipWsAndComments();
      if (source[i] === ",") {
        i++;
        continue;
      }
      if (source[i] === "]") {
        i++;
        return arr;
      }
      // Optional comma across newline in HOCON
    }
  }

  function parseObject(requireBraces = true) {
    if (requireBraces) expect("{");
    const obj = {};
    while (true) {
      skipWsAndComments();
      if (requireBraces && source[i] === "}") {
        i++;
        return obj;
      }
      if (!requireBraces && i >= len) return obj;
      if (source.startsWith("include", i) && /\s/.test(source[i + 7] || "")) {
        throw new SyntaxError(
          "HOCON parse error: runtime 'include' directives are forbidden in resolved networks. Expand includes at build time."
        );
      }
      const key = parseKey();
      skipWsAndComments();
      if (source[i] === ":" || source[i] === "=") {
        i++;
        obj[key] = parseValue();
      } else if (source[i] === "{") {
        obj[key] = parseValue();
      } else {
        throw new SyntaxError(`HOCON parse error: expected ':' or '=' after key '${key}' at offset ${i}`);
      }
      skipWsAndComments();
      if (source[i] === ",") i++;
    }
  }

  function parseValue() {
    skipWsAndComments();
    const ch = source[i];
    if (ch === "{") return parseObject(true);
    if (ch === "[") return parseArray();
    if (ch === '"' && source[i + 1] === '"' && source[i + 2] === '"') return parseTripleString();
    if (ch === '"' || ch === "'") return parseQuotedString();
    return parseBareWordOrNumber();
  }

  skipWsAndComments();
  const result = source[i] === "{" ? parseObject(true) : parseObject(false);
  skipWsAndComments();
  if (i < len) {
    throw new SyntaxError(`HOCON parse error: trailing content at offset ${i}`);
  }
  return result;
}

function resolveSubstitutions(str, variables) {
  return str.replace(/\$\{(\??)([A-Za-z0-9_.\-]+)\}/g, (_match, opt, name) => {
    if (Object.prototype.hasOwnProperty.call(variables, name)) {
      return String(variables[name]);
    }
    if (opt === "?") return "";
    throw new SyntaxError(`HOCON parse error: unresolved substitution \${${name}}`);
  });
}
