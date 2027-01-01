# Does this API need `reasoning_content` back?

DeepSeek's own API answers with this error when an agent uses tools:

> 400: The `reasoning_content` in the thinking mode must be passed back to the API.

It happens when a request has `tools` and an earlier assistant message comes back without its `reasoning_content`. Many agents and libraries drop that field. [DeepSeek's documentation](https://api-docs.deepseek.com/guides/thinking_mode) has the rule.

This script checks whether another OpenAI-compatible API has the same rule. It holds a conversation with six tool calls and leaves `reasoning_content` out on purpose, as those agents do.

```sh
API_KEY=... node check.mjs --base-url https://api.example.com/v1 --model some-model --chats 4
```

It needs Node.js 18 or newer and no packages. It costs as much as about seven short requests for each chat.

## How to fix the error

1. **Your own code:** append the whole message that the API returned, not only its text. In Python that is `messages.append(reply.choices[0].message)`.
2. **Turn thinking off:** send `extra_body={"thinking": {"type": "disabled"}}`. Hard tasks can get worse.
3. **An app that drops the field:** update it. n8n closed [its report](https://github.com/n8n-io/n8n/issues/29119) as fixed in August 2026.
4. **Another API:** use one that does not need the field, and check it with this script first.

## Results for OakLM, 1 January 2027

We run [OakLM](https://oaklm.com), so this is our own API and our own test. Every chat is in [`results/`](results).

| Model | Chats with six tool calls | Asked for `reasoning_content` | Right sum |
| --- | --- | --- | --- |
| `deepseek-v4.1-flash-1214` | 16 | 0 | 15 |
| `deepseek-v4-pro-0813` | 6 | 0 | 6 |
| `glm-5.3` | 4 | 0 | 4 |
| `kimi-k3.1-pro` | 3 | 0 | 3 |
| `kimi-k3.2-flash` | 3 | 0 | 3 |

"Right" means that the model added up the six numbers correctly after all its tool calls. Without its earlier reasoning, a model still sees your messages, its answers and the results of the tools. Difficult work over many steps can suffer from that, and this small test does not measure it.

We did not test DeepSeek's own API here, because we have no key for it. Results for other APIs are welcome as a pull request with the file that `--out` writes.

## License

MIT
