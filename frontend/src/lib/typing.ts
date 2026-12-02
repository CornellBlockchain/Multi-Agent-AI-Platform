/**
 * When each character of a typed-in example appears, in ms from the start:
 * a steady, readable pace with short pauses after punctuation, like a person
 * typing. Entry i is the time character i becomes visible.
 */
export function typingSchedule(text: string, perChar = 18, sentencePause = 150, commaPause = 60): number[] {
  const times: number[] = [];
  let t = 0;
  for (let i = 0; i < text.length; i++) {
    t += perChar;
    const prev = text[i - 1];
    if (prev === "." || prev === "?" || prev === "!") t += sentencePause;
    else if (prev === "," || prev === ";" || prev === ":") t += commaPause;
    times.push(t);
  }
  return times;
}

/** How many characters are visible `elapsed` ms after typing started. */
export function charsAt(times: number[], elapsed: number): number {
  let lo = 0;
  let hi = times.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((times[mid] ?? Infinity) <= elapsed) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
