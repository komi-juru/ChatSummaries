# ChatSummaries

Summarizes a Discord channel with AI, so you can catch up without reading everything.

<img width="654" height="772" alt="image" src="https://github.com/user-attachments/assets/b6719b69-e10c-4cf7-9d4d-f0a79304bf64" />

## Install

Install [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/), then run:

```sh
npm install -g pnpm
git clone https://github.com/Vendicated/Vencord.git
cd Vencord
git clone https://github.com/komi-juru/ChatSummaries.git src/userplugins/chatSummaries
pnpm install
pnpm build
pnpm inject
```

Select your Discord installation, restart Discord, then enable **ChatSummaries** in **Settings → Vencord → Plugins**.

## Use

Add an API key in the plugin settings, then click the summary button in the channel header.

You can summarize the last 100–2000 messages or the last 1–24 hours, either grouped by topic or split by time. Names in the summary are clickable and open the person's profile. Collecting runs in the background, so you can keep using Discord until the summary opens.

You can also add instructions for a specific channel, save the collected messages as a text file, or post each summary to a Discord webhook.

Supported engines:

- Gemini: https://aistudio.google.com/api-keys
- DeepSeek: https://platform.deepseek.com/
- OpenAI: https://platform.openai.com/api-keys (the base URL can point to any OpenAI-compatible API, like OpenRouter or Groq)

## Update

From your Vencord folder, run these commands and restart Discord:

```sh
git -C src/userplugins/chatSummaries pull --ff-only
pnpm build
```

## Privacy

Messages are loaded 50 at a time, the same way Discord loads them when you scroll up, and sent to the AI provider you chose. Nothing is stored anywhere else. If you set a webhook, the summary is posted there too.

This plugin is not affiliated with or supported by Vencord.
