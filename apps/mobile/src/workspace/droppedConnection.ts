const droppedConnection =
  /connection (reset|closed|shutdown)|unexpected end of stream|broken pipe|socket closed|network (request failed|connection)|failed to fetch/i

export function isDroppedConnection(error: unknown) {
  return error instanceof Error && droppedConnection.test(error.message)
}
