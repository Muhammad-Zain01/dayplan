import { readFileSync } from 'node:fs'
import { getCACertificates } from 'node:tls'

/** Standard certificate authorities plus Supabase's own root, which is not in any system store. */
export function loadTrustedCertificates(supabaseRootPath: string): string[] {
  return [...new Set([...getCACertificates('default'), ...getCACertificates('system'), readFileSync(supabaseRootPath, 'utf8')])]
}
