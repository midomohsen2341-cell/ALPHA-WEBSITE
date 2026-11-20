/**
 * Test stand-in for the `server-only` package.
 *
 * `server-only` throws unless it is resolved with the `react-server` condition,
 * which a plain Node test environment never sets. Every module that imports it is
 * server code anyway, so the guard is unnecessary under vitest.
 */
export {}
