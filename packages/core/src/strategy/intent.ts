/** Parse bounded, local what-if edits. Unknown words never become operations. */
export function strategyIntent(input: string) {
  const s = input
    .toLowerCase()
    .replace(/[०-९]/g, (d) => String(d.charCodeAt(0) - 2406))
    .trim();
  if (/[-−]\s*\d|\d[.,]\d|\b(?:or|either|except|not|don't)\b|अथवा|या\s+\d|नहीं/.test(s)) return null;
  const counts = (pattern: RegExp) => Array.from(s.matchAll(pattern), (m) => Number(m[1]));
  const medals = counts(/(\d+)\s*(?:medals?\b|पदक)/g);
  const slots = counts(/(\d+)\s*(?:slots?\b|स्लॉट)/g);
  const campContext = /camp|facility|venue|शिविर|सुविधा|मैदान/.test(s);
  const close = campContext && /clos(?:e|ed|ure)|unavailable|बंद/.test(s);
  const open = campContext && /reopen|खोल|खुला/.test(s);
  if (open && close) return null;
  const campChange = close ? true : open ? false : undefined;
  const category = counts(/(?:category|वर्ग)\s*(\d+)/g);
  if (category.length > 1) return null;
  const focus =
    campContext || /slot|resource|स्लॉट|संसाधन/.test(s)
      ? ('resources' as const)
      : /why|evidence|gap|क्यों|साक्ष्य|अंतर/.test(s)
        ? ('evidence' as const)
        : ('target' as const);
  if (
    medals.length > 1 ||
    slots.length > 1 ||
    /\b(?:more|less|fewer|add|remove)\b|घटा|बढ़ा|कम करो/.test(s) ||
    medals.some((v) => v < 1 || v > 1000) ||
    slots.some((v) => v > 1000)
  )
    return null;
  if (
    !medals.length &&
    !slots.length &&
    campChange === undefined &&
    !/target|evidence|gap|resource|why|लक्ष्य|साक्ष्य|अंतर|संसाधन|क्यों/.test(s)
  )
    return null;
  return { target: medals[0], slots: slots[0], campChange, category: category[0], focus };
}
