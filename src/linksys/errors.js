// -----------------------------------------------------------------------------
// The errors of the JNAP interface, sorted into a few kinds the rest of the
// code (and the user) can act on. A message never carries the password nor
// the authorization header: the client builds it from an HTTP status, a JNAP
// result code or a socket code.
// -----------------------------------------------------------------------------

export const ERROR_KINDS = Object.freeze({
  // Nothing answers at the address (refused, timed out, no route).
  UNREACHABLE: 'unreachable',
  // Something answers, but not JNAP (another router, a web page).
  NOT_LINKSYS: 'not_linksys',
  // The admin password is refused, or the router delays the next check.
  AUTH: 'auth',
  // This firmware does not know the action.
  UNSUPPORTED: 'unsupported',
  // Any other JNAP error.
  PROTOCOL: 'protocol',
});

export class LinksysError extends Error {
  /**
   * @param {string} kind one of ERROR_KINDS
   * @param {string} message
   * @param {string|null} [code]
   */
  constructor(kind, message, code = null) {
    super(message);
    this.name = 'LinksysError';
    this.kind = kind;
    // The socket code of an unreachable router (ECONNREFUSED, ECONNRESET…).
    this.code = code;
  }
}
