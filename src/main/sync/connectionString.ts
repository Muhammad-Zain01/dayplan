export const MAX_CONNECTION_STRING_LENGTH = 2_048

export interface ConnectionDetails {
  host: string
  port: number
  user: string
  password: string
  database: string
}

const FORMAT_HELP = 'Paste the full connection string. It starts with postgresql:// and includes the password. If the password has special characters, they must be percent-encoded.'

function decode(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new Error(FORMAT_HELP)
  }
}

/** Reads a Supabase connection string. Error messages never repeat any part of it. */
export function parseConnectionString(input: string): ConnectionDetails {
  const value = input.trim()
  if (value.length > MAX_CONNECTION_STRING_LENGTH) throw new Error('The connection string is too long.')
  if (!/^postgres(ql)?:\/\//i.test(value)) throw new Error(FORMAT_HELP)
  if (/\[your-?password\]/i.test(value)) throw new Error('Replace [YOUR-PASSWORD] in the connection string with your database password.')
  let url: URL
  try {
    url = new URL(value)
  } catch {
    throw new Error(FORMAT_HELP)
  }
  const host = decode(url.hostname).replace(/^\[(.*)\]$/, '$1')
  const user = decode(url.username)
  const password = decode(url.password)
  const database = decode(url.pathname.slice(1))
  if (!host || !user || !password || !database || database.includes('/') || url.hash) throw new Error(FORMAT_HELP)
  if (['disable', 'allow', 'no-verify'].includes(url.searchParams.get('sslmode')?.toLowerCase() ?? '')) {
    throw new Error('Dayplan only uses verified secure connections. Remove the sslmode setting from the connection string.')
  }
  const port = url.port ? Number(url.port) : 5432
  if (port === 6543) throw new Error('This is the Transaction pooler string. In Supabase, choose Connect, then copy the Session pooler string (port 5432).')
  return { host, port, user, password, database }
}
