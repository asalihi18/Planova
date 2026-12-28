/** Wecker im Hintergrund: In verdeckten Tabs bremst der Browser normale Timer auf bis zu eine Minute. */
let id = 0
self.onmessage = (e: MessageEvent<number | null>) => {
  clearTimeout(id)
  if (e.data !== null) id = setTimeout(() => self.postMessage(0), e.data) as unknown as number
}
