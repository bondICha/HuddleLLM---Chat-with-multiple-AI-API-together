// No telemetry is sent from the desktop application.
export const Sentry = {
  captureException(_error: unknown, _context?: unknown) {},
  captureMessage(_message: string, _context?: unknown) {},
  setUser(_user: unknown) {},
}
