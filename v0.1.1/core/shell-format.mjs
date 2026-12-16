export function formatMetricLabel(label, count) {
  const clean = String(label || 'moves').trim();
  if (count === 1) {
    if (/^(turns|swaps|moves|flips|steps|probes|checks|inspects)$/i.test(clean)) {
      return clean.slice(0, -1);
    }
    if (/(?:x|ch|sh|ss)es$/i.test(clean)) {
      return clean.slice(0, -2);
    }
    return clean.endsWith('s') && !clean.endsWith('ss') && clean.length > 2 ? clean.slice(0, -1) : clean;
  }
  if (/^(turn|swap|move|flip|step|probe|check|inspect)$/i.test(clean)) {
    return `${clean}s`;
  }
  if (/^(fix|patch|match)$/i.test(clean)) {
    return `${clean}es`;
  }
  return clean;
}

export function formatParComparison(result, { hintsUsed = 0 } = {}) {
  const diff = result.score - result.par;
  const unit = formatMetricLabel(result.metricLabel, result.score);
  const base = `Score: ${result.score} ${unit} · Par: ${result.par}`;
  let summary;
  if (!result.solved) {
    summary = `${base} · Incomplete`;
  } else if (diff === 0) {
    summary = `${base} · On Par`;
  } else if (diff < 0) {
    summary = `${base} · ${Math.abs(diff)} under Par`;
  } else {
    summary = `${base} · ${diff} over Par`;
  }
  const safeHints = Number.isFinite(hintsUsed) && hintsUsed > 0
    ? Math.floor(hintsUsed)
    : (Number.isFinite(result?.hintsUsed) && result.hintsUsed > 0 ? Math.floor(result.hintsUsed) : 0);
  if (safeHints > 0) {
    return `${summary} \u00b7 ${safeHints} ${safeHints === 1 ? 'hint' : 'hints'}`;
  }
  return summary;
}

export function formatShareStrip(shareStrip, { hintsUsed = 0 } = {}) {
  const text = typeof shareStrip === 'string' ? shareStrip.trim() : '';
  const safeHints = Number.isFinite(hintsUsed) && hintsUsed > 0 ? Math.floor(hintsUsed) : 0;
  if (!text || safeHints <= 0) return text;
  if (/\b\d+\s+hints?\b/i.test(text)) return text;
  return `${text} \u00b7 ${safeHints} ${safeHints === 1 ? 'hint' : 'hints'}`;
}
