export function groupOwnEvents(events, now) {
  const upcoming = []
  const recent = []
  const unknown = []
  for (const event of events) {
    if (!Number.isFinite(event.startMs)) unknown.push(event)
    else if (event.startMs > now) upcoming.push(event)
    else recent.push(event)
  }
  upcoming.sort((a, b) => a.startMs - b.startMs)
  recent.sort((a, b) => b.startMs - a.startMs)
  return { upcoming, recent, unknown }
}
