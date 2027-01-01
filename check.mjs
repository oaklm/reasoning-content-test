#!/usr/bin/env node
// Does an OpenAI-compatible API accept a conversation with tools whose earlier answers come back without `reasoning_content`?
// Many agents drop that field, and DeepSeek's own API then answers 400. This script does on purpose what those agents do.
//
//   API_KEY=... node check.mjs --base-url https://api.example.com/v1 --model some-model [--chats 4] [--steps 6] [--out file.json]
//
// No packages, no data leaves your machine except the small requests to the API you name. Node.js 18 or newer.
import { writeFileSync } from 'node:fs'

const options = Object.fromEntries(process.argv.slice(2).join(' ').split('--').filter(Boolean).map((part) => part.trim().split(/\s+/)))
const base = (options['base-url'] ?? '').replace(/\/$/, '')
const models = (options.model ?? '').split(',').filter(Boolean)
const chats = Number(options.chats ?? 4)
const key = process.env.API_KEY
if (!base || !models.length || !key) {
  console.error('Usage: API_KEY=... node check.mjs --base-url https://api.example.com/v1 --model some-model')
  process.exit(2)
}

// The model has to ask for one city after the other and then add the numbers up, so a lost step shows in the answer.
const degrees = Object.fromEntries(Object.entries({ Lisbon: 18, Oslo: -4, Cairo: 22, Lima: 25, Seoul: 1, Quito: 15 }).slice(0, Number(options.steps ?? 6)))
const sum = Object.values(degrees).reduce((a, b) => a + b, 0)
const tools = [
  {
    type: 'function',
    function: {
      name: 'get_weather',
      description: 'The temperature of one city now. Call it for one city at a time.',
      parameters: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'] },
    },
  },
]
const question = `Get the temperature of ${Object.keys(degrees).join(', ')} with the tool, strictly one city per step and never two calls at once. Wait for each result. Then answer with the sum of all numbers only.`

const wait = (ms) => new Promise((done) => setTimeout(done, ms))
async function send(body) {
  for (;;) {
    const res = await fetch(base + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(120_000),
    })
    const text = await res.text()
    if (res.status !== 429) return { status: res.status, body: JSON.parse(text) }
    await wait(1000 * Number(res.headers.get('retry-after') ?? 5) + 500)
  }
}

async function chat(model, effort) {
  const messages = [{ role: 'user', content: question }]
  let steps = 0
  while (steps < 12) {
    const { status, body } = await send({ model, messages, tools, max_tokens: 1500, ...(effort && { reasoning_effort: effort }) })
    if (status !== 200) return { model, effort: effort ?? 'default', steps, result: 'error', status, message: body.error?.message }
    const { message } = body.choices[0]
    if (!message.tool_calls?.length) return { model, effort: effort ?? 'default', steps, result: message.content?.includes(String(sum)) ? 'right' : 'wrong', answer: message.content?.slice(0, 120) }
    steps++
    // The point of this test: content and tool calls go back, reasoning_content does not.
    messages.push({ role: 'assistant', content: message.content ?? '', tool_calls: message.tool_calls })
    for (const call of message.tool_calls) {
      const { city } = JSON.parse(call.function.arguments)
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify({ city, celsius: degrees[city] ?? null }) })
    }
  }
  return { model, effort: effort ?? 'default', steps, result: 'too many steps' }
}

const results = []
for (const model of models) {
  const rows = await Promise.all(Array.from({ length: chats }, (_, i) => chat(model, i % 2 ? 'high' : undefined)))
  results.push(...rows)
  for (const row of rows) console.log(`${row.model}  effort ${row.effort}  ${row.steps} tool steps  ${row.result}${row.message ? '  ' + row.status + ' ' + row.message : ''}`)
}
const needed = results.some(({ message }) => /reasoning_content/.test(message ?? ''))
const right = results.filter(({ result }) => result === 'right').length
console.log(`\n${right} of ${results.length} chats reached the right answer. ${needed ? 'This API wants reasoning_content back.' : 'No answer asked for reasoning_content.'}`)
if (options.out) writeFileSync(options.out, JSON.stringify({ date: new Date().toISOString().slice(0, 10), baseUrl: base, steps: Object.keys(degrees).length, results }, null, 2) + '\n')
