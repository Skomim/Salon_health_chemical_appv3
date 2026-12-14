/**
 * Strict SVG sanitizer for imported GHS01.svg - GHS09.svg pictograms.
 * Blocks scripts, event handlers, external references, entities, foreignObject, and unsafe tags.
 * Sanitized SVGs are converted to image data URLs and rendered strictly via <img alt="...">,
 * never injected as raw DOM markup.
 */

const ALLOWED_TAGS = new Set([
  'svg',
  'g',
  'path',
  'polygon',
  'polyline',
  'rect',
  'circle',
  'ellipse',
  'line',
  'title',
  'desc',
  'defs',
  'clippath',
  'lineargradient',
  'radialgradient',
  'stop',
]);

const ALLOWED_ATTRS = new Set([
  'xmlns',
  'viewbox',
  'width',
  'height',
  'preserveaspectratio',
  'd',
  'points',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fill',
  'fill-rule',
  'fill-opacity',
  'stroke',
  'stroke-width',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-opacity',
  'stroke-dasharray',
  'opacity',
  'transform',
  'id',
  'clip-path',
  'offset',
  'stop-color',
  'stop-opacity',
  'gradientunits',
  'gradienttransform',
  'version',
]);

const FORBIDDEN_PATTERNS = [
  /<!doctype/i,
  /<!entity/i,
  /<\s*script\b/i,
  /<\s*foreignobject\b/i,
  /<\s*iframe\b/i,
  /<\s*object\b/i,
  /<\s*embed\b/i,
  /<\s*image\b/i,
  /<\s*use\b/i,
  /<\s*style\b/i,
  /<\s*a\b/i,
  /<\s*animate/i,
  /<\s*set\b/i,
  /\bon[a-z]+\s*=/i,
  /javascript\s*:/i,
  /vbscript\s*:/i,
  /data\s*:/i,
  /@import/i,
];

function hasExternalUrlReference(value: string): boolean {
  const lower = value.toLowerCase();
  if (lower.includes('http://') || lower.includes('https://') || lower.includes('//')) {
    return true;
  }
  // Allow only internal url(#local-id) references for clip-path / gradients
  const urlMatches = value.match(/url\s*\(([^)]*)\)/gi);
  if (urlMatches) {
    for (const match of urlMatches) {
      const inner = match
        .replace(/^url\s*\(/i, '')
        .replace(/\)$/, '')
        .trim()
        .replace(/^['"]|['"]$/g, '');
      if (!/^#[a-zA-Z0-9_-]+$/.test(inner)) {
        return true;
      }
    }
  }
  return false;
}

function escapeXmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const ALLOWED_STYLE_PROPS = new Set([
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'stroke-dasharray',
  'opacity',
  'clip-rule',
]);

const SAFE_STYLE_VALUE_RE =
  /^(none|currentcolor|transparent|#[0-9a-f]{3,8}|[a-z]{3,20}|-?\d+(?:\.\d+)?(?:px|pt|%)?|nonzero|evenodd|butt|round|square|miter|bevel|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;

function sanitizeSvgStyleAttr(rawStyle: string, filename: string): string {
  if (hasExternalUrlReference(rawStyle) || /expression|javascript:|@import|behavior/i.test(rawStyle)) {
    throw new Error(`Icon ${filename} contains blocked CSS in style attribute.`);
  }
  const declarations = rawStyle
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean);
  const safeParts: string[] = [];
  for (const decl of declarations) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const val = decl.slice(colonIdx + 1).trim();
    if (!ALLOWED_STYLE_PROPS.has(prop)) {
      throw new Error(`Icon ${filename} contains unsupported CSS property "${prop}".`);
    }
    if (!SAFE_STYLE_VALUE_RE.test(val)) {
      throw new Error(`Icon ${filename} contains blocked CSS value for "${prop}".`);
    }
    safeParts.push(`${prop}:${val}`);
  }
  return safeParts.join(';');
}

/**
 * Validates and sanitizes an SVG string. Throws if the SVG contains unsafe or external constructs.
 */
export function sanitizeSvgMarkup(rawSvg: string, filename: string): string {
  if (!rawSvg || typeof rawSvg !== 'string') {
    throw new Error(`Icon ${filename} is empty.`);
  }

  // Strip XML declaration and comments before structural validation
  const cleaned = rawSvg
    .replace(/^\uFEFF/, '')
    .replace(/<\?xml[\s\S]*?\?>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .trim();

  if (!cleaned.startsWith('<svg') && !cleaned.startsWith('<SVG')) {
    throw new Error(`Icon ${filename} does not start with an <svg> root element.`);
  }

  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(cleaned)) {
      throw new Error(`Icon ${filename} contains blocked SVG markup or external references.`);
    }
  }

  // Tokenize tags and reconstruct strictly from allowlisted elements and attributes
  const tagRegex = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*?)(\/?)>/g;
  let lastIndex = 0;
  let output = '';
  let rootSeen = false;
  let match: RegExpExecArray | null;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    const textBetween = cleaned.slice(lastIndex, match.index);
    // Only allow plain text (e.g. inside <title> or whitespace between tags), no stray '<'
    if (textBetween.includes('<')) {
      throw new Error(`Icon ${filename} has malformed XML syntax.`);
    }
    output += textBetween;
    lastIndex = tagRegex.lastIndex;

    const [, closingSlash, rawTagName, rawAttrs, selfClosing] = match;
    const tagLower = rawTagName.toLowerCase();

    if (!ALLOWED_TAGS.has(tagLower)) {
      throw new Error(`Icon ${filename} uses unsupported SVG element <${rawTagName}>.`);
    }

    if (tagLower === 'svg' && !closingSlash) {
      rootSeen = true;
    }

    if (closingSlash) {
      output += `</${rawTagName}>`;
      continue;
    }

    // Parse attributes strictly
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    const safeAttrs: string[] = [];
    let hasXmlns = false;
    let hasViewBox = false;
    let rootWidth: string | null = null;
    let rootHeight: string | null = null;
    let attrMatch: RegExpExecArray | null;

    while ((attrMatch = attrRegex.exec(rawAttrs)) !== null) {
      const attrName = attrMatch[1];
      const attrLower = attrName.toLowerCase();
      const attrVal = (attrMatch[2] ?? attrMatch[3] ?? '').trim();

      if (attrLower.startsWith('on') || attrLower === 'href' || attrLower === 'xlink:href') {
        throw new Error(`Icon ${filename} contains blocked attribute "${attrName}".`);
      }

      if (attrLower === 'style') {
        const cleanStyle = sanitizeSvgStyleAttr(attrVal, filename);
        if (cleanStyle) {
          safeAttrs.push(`style="${escapeXmlAttr(cleanStyle)}"`);
        }
        continue;
      }

      if (attrLower === 'xmlns') {
        if (attrVal !== 'http://www.w3.org/2000/svg') {
          throw new Error(`Icon ${filename} has an invalid XML namespace.`);
        }
        hasXmlns = true;
        safeAttrs.push(`xmlns="http://www.w3.org/2000/svg"`);
        continue;
      }

      // Skip harmless editor/RDF metadata namespace declarations (xmlns:dc, xmlns:cc, xmlns:rdf, xmlns:svg)
      if (attrLower.startsWith('xmlns:') || attrLower === 'xml:space') {
        continue;
      }

      if (!ALLOWED_ATTRS.has(attrLower)) {
        // Ignore benign editor metadata attributes, but reject anything containing URLs
        if (hasExternalUrlReference(attrVal)) {
          throw new Error(`Icon ${filename} contains an external reference in "${attrName}".`);
        }
        continue;
      }

      if (hasExternalUrlReference(attrVal)) {
        throw new Error(`Icon ${filename} contains an external reference in "${attrName}".`);
      }

      if (tagLower === 'svg') {
        if (attrLower === 'viewbox') hasViewBox = true;
        if (attrLower === 'width') rootWidth = attrVal;
        if (attrLower === 'height') rootHeight = attrVal;
      }

      safeAttrs.push(`${attrName}="${escapeXmlAttr(attrVal)}"`);
    }

    if (tagLower === 'svg') {
      if (!hasXmlns) {
        safeAttrs.unshift('xmlns="http://www.w3.org/2000/svg"');
      }
      if (
        !hasViewBox &&
        rootWidth &&
        rootHeight &&
        /^\d+(?:\.\d+)?$/.test(rootWidth) &&
        /^\d+(?:\.\d+)?$/.test(rootHeight)
      ) {
        safeAttrs.push(`viewBox="0 0 ${rootWidth} ${rootHeight}"`);
      }
    }

    const attrsStr = safeAttrs.length > 0 ? ' ' + safeAttrs.join(' ') : '';
    output += `<${rawTagName}${attrsStr}${selfClosing ? ' /' : ''}>`;
  }

  const trailing = cleaned.slice(lastIndex).trim();
  if (trailing.length > 0) {
    throw new Error(`Icon ${filename} has unexpected trailing content.`);
  }
  if (!rootSeen) {
    throw new Error(`Icon ${filename} is missing a valid <svg> element.`);
  }

  return output.trim();
}

/**
 * Encodes a sanitized SVG string into an image data URL safe for <img src=...>.
 */
export function svgToImageDataUrl(sanitizedSvg: string): string {
  const utf8 = new TextEncoder().encode(sanitizedSvg);
  let binary = '';
  for (let i = 0; i < utf8.length; i++) {
    binary += String.fromCharCode(utf8[i]);
  }
  const base64 =
    typeof btoa === 'function'
      ? btoa(binary)
      : Buffer.from(utf8).toString('base64');
  return `data:image/svg+xml;base64,${base64}`;
}
