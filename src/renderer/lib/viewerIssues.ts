export type ViewerIssue = 'Audio' | 'Picture' | 'Playback'

const audio = /\b(?:(?:no|without|lost) (?:any )?(?:sound|audio)|(?:cannot|can'?t|couldn'?t|can barely) hear|(?:sound|audio|mic(?:rophone)?) (?:is |has )?(?:(?:too |very )?quiet|low|muted|off|gone|cut(?:ting)? out|not working|out of sync|garbled|distorted|echo(?:ing)?))\b/i
const picture = /\b(?:(?:no|lost) (?:picture|video)|black screen|(?:cannot|can'?t|couldn'?t) see|blurr?y|blurred|out of focus|pixelat(?:ed|ion)|(?:picture|video) (?:is )?(?:dark|choppy|garbled))\b/i
const playback = /\b(?:buffer(?:ing|s)|freez(?:ing|es)|frozen|(?:stream|video|player) (?:is |will )?(?:down|stuck|(?:not|won't) (?:load|play|start)|keeps stopping)|(?:cannot|can'?t|couldn'?t) (?:watch|load|play))\b/i
const resolved = /\b(?:work(?:s|ing) now|fixed now|back now|(?:can hear|can see) (?:it )?now|(?:no more|no longer|not) (?:blurr?y|buffering|freezing|(?:sound|audio|video) (?:problems|issues)))\b/i

export function viewerIssues(text: string): ViewerIssue[] {
  const normalized = text.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
  const message = normalized.replace(/\bno (?:sound|audio|video|picture) (?:problems|issues)\b/gi, '')
    .replace(/\b(?:no more|no longer|no|not) (?:blurr?y|buffering|freezing|frozen)\b/gi, '')
  const issues = new Set<ViewerIssue>()
  for (const clause of message.split(/[.!?,;]|\b(?:and|but)\b/i)) {
    if (resolved.test(clause)) {
      const named: ViewerIssue[] = []
      if (/\b(?:audio|sound|hear|mic)\b/i.test(clause)) named.push('Audio')
      if (/\b(?:picture|video|see|screen|blurr?y)\b/i.test(clause)) named.push('Picture')
      if (/\b(?:player|stream|buffering|freezing)\b/i.test(clause)) named.push('Playback')
      if (named.length) named.forEach((issue) => issues.delete(issue))
      else issues.clear()
      continue
    }
    if (audio.test(clause)) issues.add('Audio')
    if (picture.test(clause)) issues.add('Picture')
    if (playback.test(clause)) issues.add('Playback')
  }
  return [...issues]
}
