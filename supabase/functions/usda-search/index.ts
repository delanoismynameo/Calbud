// Searches USDA FoodData Central for the app's food search and barcode lookup.
// The USDA API key lives here, on the server: the browser used to carry it, which put it in the public bundle.
// Only signed-in users: the gateway checks the JWT (verify_jwt, the default) and getUser below does too.
//
// POST { q: string, kind?: 'generic' | 'branded' } -> { foods: [...] } (USDA's foods array as it is; the app normalizes it)
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

const supabase = createClient(
  Deno.env.get('SUPABASE_URL') ?? '',
  Deno.env.get('SUPABASE_ANON_KEY') ?? ''
)

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function reply(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })
}

// The data types each kind asks USDA for; the app sends only the kind, so this is the only place they are set.
const DATA_TYPES: Record<'generic' | 'branded', string[]> = {
  generic: ['Foundation', 'SR Legacy', 'Survey (FNDDS)'],
  branded: ['Branded'],
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply(405, { error: 'Use POST' })

  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: { user } } = await supabase.auth.getUser(token)
  if (!user) return reply(401, { error: 'Sign in first' })

  const apiKey = Deno.env.get('USDA_API_KEY')
  if (!apiKey) return reply(500, { error: 'USDA key not configured' })

  let body: { q?: unknown; kind?: unknown }
  try { body = (await req.json()) ?? {} } catch { return reply(400, { error: 'Send JSON' }) }
  const q = typeof body.q === 'string' ? body.q.trim().slice(0, 100) : ''
  if (q === '') return reply(400, { error: 'Send q' })
  const kind: 'generic' | 'branded' = body.kind === 'branded' ? 'branded' : 'generic'

  try {
    const res = await fetch(`https://api.nal.usda.gov/fdc/v1/foods/search?api_key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: q, dataType: DATA_TYPES[kind], pageSize: 25 }),
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return reply(502, { error: `USDA answered ${res.status}` })
    const data = await res.json() as { foods?: unknown }
    return reply(200, { foods: Array.isArray(data.foods) ? data.foods : [] })
  } catch {
    return reply(502, { error: 'USDA did not answer' })
  }
})
