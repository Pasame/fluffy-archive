(function () {
  'use strict';

  // Match the entire cell. A second condition, an alternative or a footnote
  // containing a number must never become part of the target by accident.
  const decimal = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
  const target = new RegExp(
    String.raw`^(?:(?:마을|비전투|전투) +)?(초당 +)?(최대|최소|≥|≤|>=|<=|>|<)? *` +
    String.raw`(${decimal})(%)?(?: *(?:~|–) *(${decimal})(%)?)? *(\+|이상|이하|미만|초과|까지)?$`
  );
  const entry = new RegExp(String.raw`^(초당 +)?(${decimal}) *(%)?$`);
  const bounds = {
    '최소': 'min', '≥': 'min', '>=': 'min', '이상': 'min', '+': 'min',
    '최대': 'max', '≤': 'max', '<=': 'max', '이하': 'max', '까지': 'max',
    '>': 'gt', '초과': 'gt', '<': 'lt', '미만': 'lt',
  };

  function number(text) {
    const literal = text.replaceAll(',', '');
    // Reject values that could silently round onto a boundary in a JS Number.
    return literal.replace('.', '').length <= 15 ? Number(literal) : null;
  }

  function parse(text) {
    if (typeof text !== 'string') return null;
    const match = target.exec(text.trim());
    if (!match) return null;
    const [, rate, prefix, first, percent, last, lastPercent, suffix] = match;
    if (rate && (percent || lastPercent)) return null;
    const unit = rate ? '초당' : percent || lastPercent ? '%p' : '';
    const low = number(first);
    if (low === null) return null;
    if (last) {
      if (prefix || (suffix && suffix !== '+') || (percent && !lastPercent)) return null;
      const high = number(last);
      if (high === null || high < low) return null;
      // A trailing + qualifies the published range. Compare to both printed
      // endpoints without implying the second one is an in-game cap.
      return { low, high, unit, kind: suffix ? 'range-plus' : 'range' };
    }
    if (prefix && suffix) return null;
    const kind = bounds[prefix || suffix] || 'exact';
    if (kind === 'min' || kind === 'gt') return { low, high: null, unit, kind };
    if (kind === 'max' || kind === 'lt') return { low: null, high: low, unit, kind };
    return { low, high: low, unit, kind };
  }

  // Explicit alternatives are separate goals. Never read "134 / 160" as a range.
  function targets(text) {
    if (typeof text !== 'string') return [];
    const parts = text.trim().split(/\s+(?:\/|또는)\s+/);
    if (parts.slice(1).some(label => /^(?:마을|비전투|전투) /.test(label))) return [];
    const items = parts.map(label => ({ label, target: parse(label) }));
    if (!items.every(item => item.target && item.target.unit === items[0].target.unit)) return [];
    return items;
  }

  function decimalPlaces(value) {
    const [mantissa, exponent = 0] = String(value).split('e');
    return (mantissa.split('.')[1] || '').length - Number(exponent);
  }

  function compare(parsed, inputString) {
    const invalid = { state: 'invalid', delta: null };
    if (!parsed || typeof inputString !== 'string') return invalid;
    const input = inputString.trim();
    if (!input) return { state: 'empty', delta: null };
    const match = entry.exec(input);
    const { low, high, unit, kind } = parsed;
    if (!match || (match[1] && unit !== '초당') || (match[3] && unit !== '%p')) return invalid;
    const value = number(match[2]);
    if (value === null) return invalid;
    if (kind === 'range' || kind === 'range-plus') {
      if (value >= low && value <= high) return { state: 'within', delta: 0 };
    }
    const boundary = low === null || (high !== null && value > high) ? high : low;
    if (!Number.isFinite(boundary)) return invalid;
    const places = Math.max(decimalPlaces(value), decimalPlaces(boundary));
    const delta = Number((value - boundary).toFixed(places));
    if (low !== null && (value < low || (value === low && kind === 'gt'))) return { state: 'below', delta };
    if (high !== null && (value > high || (value === high && kind === 'lt'))) return { state: 'above', delta };
    return { state: delta === 0 ? 'equal' : 'within', delta };
  }

  const api = { parse, targets, compare };
  if (typeof window === 'object') window.ArchiveStatDifference = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})();
